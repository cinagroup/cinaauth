import { getOAuthProviderState } from "@cinaauth/oauth-provider";
import type { CinaAuthPlugin } from "cinaauth";
import { createAuthMiddleware } from "cinaauth/api";
import { parseSetCookieHeader } from "cinaauth/cookies";
import { verifyBridgeSecret } from "./admin-oidc-bridge";
import { shopClient } from "./cinashop-oidc";
import { createDatabase } from "./database";
import type { CloudflareBindings } from "./env";

export const SHOP_FACTOR_URL = "https://cinashop-status.internal/staff-factor";
const emailPath = "/sign-in/email-otp";
const totpPath = "/two-factor/verify-totp";
const opaque = (v: unknown): v is string =>
	typeof v === "string" && /^[\w-]{43}$/.test(v);
const identifier = (v: unknown): v is string =>
	typeof v === "string" && /^[\w.-]{1,256}$/.test(v);
const hash = async (value: string) => {
	const bytes = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(value),
	);
	return btoa(String.fromCharCode(...new Uint8Array(bytes)));
};

/**
 * Observe only provider-verified authorization requests, after the two-factor
 * gate (+100) and before OAuth continuation (-100). A trusted device skips
 * the challenge and must never count. Enrollment also replaces a session,
 * but its returned token is not the newly minted challenge session.
 */
export function staffFactorPlugin(env: CloudflareBindings): CinaAuthPlugin {
	return {
		id: "cinashop-staff-factor",
		hooks: {
			after: [
				{
					matcher: (ctx) => ctx.path === emailPath || ctx.path === totpPath,
					handler: createAuthMiddleware(async (ctx) => {
						const state = await getOAuthProviderState();
						if (
							!state?.query ||
							!state.querySignature ||
							!state.signedQueryIssuedAt
						)
							return;
						const age = Date.now() - state.signedQueryIssuedAt.getTime();
						if (!Number.isFinite(age) || age < 0 || age > 300000) return;
						const params = new URLSearchParams(state.query);
						const client = shopClient(env, params.get("client_id") ?? "");
						const nonce = params.get("nonce");
						if (
							!client?.staff ||
							!opaque(nonce) ||
							params.get("redirect_uri") !== client.redirect ||
							params.get("code_challenge_method") !== "S256" ||
							!opaque(params.get("code_challenge")) ||
							[
								"nonce",
								"client_id",
								"redirect_uri",
								"code_challenge",
								"code_challenge_method",
							].some((k) => params.getAll(k).length !== 1)
						)
							return;
						const cookie = ctx.context.createAuthCookie("two_factor").name;
						const data = ctx.context.returned as
							| { twoFactorRedirect?: unknown; token?: unknown }
							| undefined;
						const current = ctx.context.newSession;
						const first = ctx.path === emailPath;
						if (
							first
								? current || data?.twoFactorRedirect !== true
								: !current ||
									!current.session.token ||
									data?.token !== current.session.token
						)
							return;
						const challenge = first
							? parseSetCookieHeader(
									ctx.context.responseHeaders?.get("set-cookie") ?? "",
								)
									.get(cookie)
									?.value.split(".")[0]
							: await ctx.getSignedCookie(cookie, ctx.context.secret);
						if (!challenge || !/^2fa-[\w-]{20}$/.test(challenge)) return;
						const sub = first
							? (
									await ctx.context.internalAdapter.findVerificationValue(
										challenge,
									)
								)?.value
							: current?.user.id;
						if (!identifier(sub)) return;
						// Even a second valid request carrying the same nonce must not complete this challenge.
						const digest = await hash(challenge + ":" + state.querySignature);
						const db = createDatabase(env);
						try {
							if (first) {
								await db.query(`DELETE FROM cinashop_staff.proof WHERE started_at < now() - interval '9 hours'
          OR (used_at IS NULL AND started_at < now() - interval '5 minutes')`);
								await db.query(
									`INSERT INTO cinashop_staff.proof (nonce,client,subject,challenge,factor_id)
         SELECT $1,$2,u.id,$4,f.id FROM "user" u JOIN "twoFactor" f ON f."userId"=u.id
         WHERE u.id=$3 AND u."twoFactorEnabled"=true AND f.verified=true AND u."emailVerified"=true
         AND u.banned IS NOT TRUE AND u."isAnonymous" IS NOT TRUE ON CONFLICT DO NOTHING`,
									[nonce, client.id, sub, digest],
								);
							} else {
								await db.query(
									`UPDATE cinashop_staff.proof p SET sid=s.id,verified_at=clock_timestamp()
        FROM "session" s, "twoFactor" f WHERE p.nonce=$1 AND p.client=$2 AND p.subject=$3 AND p.challenge=$4
        AND s.id=$5 AND s."userId"=p.subject AND s."impersonatedBy" IS NULL
        AND f.id=p.factor_id AND f."userId"=s."userId" AND f.verified=true
        AND p.sid IS NULL AND p.started_at > now() - interval '5 minutes'`,
									[nonce, client.id, sub, digest, current?.session.id],
								);
							}
						} finally {
							await db.end().catch(() => undefined);
						}
					}),
				},
			],
		},
	};
}

/** Only the matching confidential client can spend this proof, once, after grant and token validation. */
export async function consumeStaffFactor(
	request: Request,
	env: CloudflareBindings,
	open = createDatabase,
) {
	const reply = (status: number) =>
		Response.json(
			{ verified: status === 200 },
			{ status, headers: { "Cache-Control": "no-store" } },
		);
	if (
		request.url !== SHOP_FACTOR_URL ||
		request.method !== "POST" ||
		env.CINAAUTH_CUTOVER_STATE !== "live" ||
		!(await verifyBridgeSecret(
			request.headers.get("x-cinashop-secret"),
			env.CINASHOP_STATUS_SECRET,
		))
	)
		return reply(403);
	const body = await request.json<Record<string, unknown>>().catch(() => null);
	if (
		!body ||
		Object.keys(body).length !== 5 ||
		!identifier(body.clientId) ||
		!identifier(body.sub) ||
		!identifier(body.sid) ||
		!opaque(body.nonce) ||
		!Number.isSafeInteger(body.authTime)
	)
		return reply(400);
	const client = shopClient(env, body.clientId);
	if (
		!client?.staff ||
		!(await verifyBridgeSecret(
			request.headers.get("x-cinashop-client"),
			client.secret,
		))
	)
		return reply(403);
	let db: ReturnType<typeof open> | undefined;
	try {
		db = open(env);
		const result = await db.query(
			`UPDATE cinashop_staff.proof p SET used_at=clock_timestamp()
      FROM "session" s JOIN "user" u ON u.id=s."userId" JOIN "twoFactor" f ON f."userId"=u.id
        JOIN "oauthConsent" a ON a."userId"=u.id JOIN "oauthClient" c ON a."clientId"=c."clientId"
      WHERE p.nonce=$1 AND p.client=$2 AND p.subject=$3 AND p.sid=$4 AND p.used_at IS NULL
        AND p.factor_id=f.id AND f.verified=true AND u."twoFactorEnabled"=true
        AND s.id=p.sid AND u.id=p.subject AND s."impersonatedBy" IS NULL AND s."expiresAt">now()
        AND floor(extract(epoch FROM s."createdAt"))=$5 AND p.started_at>now()-interval '5 minutes'
        AND p.verified_at BETWEEN p.started_at AND clock_timestamp()
        AND u.banned IS NOT TRUE AND u."isAnonymous" IS NOT TRUE AND u."emailVerified"=true
        AND a."clientId"=p.client AND c.id=$6 AND c.disabled=false AND a."referenceId" IS NULL
        AND a.scopes::jsonb @> '["openid","email"]'::jsonb`,
			[
				body.nonce,
				client.id,
				body.sub,
				body.sid,
				body.authTime,
				client.id + ":first-party",
			],
		);
		return reply(result.rowCount === 1 ? 200 : 403);
	} catch {
		return reply(503);
	} finally {
		await db?.end().catch(() => undefined);
	}
}
