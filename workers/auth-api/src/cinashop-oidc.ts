import { ADMIN_OIDC_CLIENT_SECRET_PREFIX } from "@cinaauth/auth-web-contract";
import { verifyBridgeSecret } from "./admin-oidc-bridge";
import { hashOidcClientSecret } from "./admin-oidc-client";
import { hasBuyerHolds } from "./cinashop-holds";
import { createDatabase } from "./database";
import type { DeliveryMessage } from "./delivery";
import { deliverToWebhook } from "./delivery";
import type { CloudflareBindings } from "./env";

const clients = {
	"cinashop-kefu": {
		prefix: "kefu.",
		secret: "CINASHOP_KEFU_OIDC_SECRET",
		name: "CinaShop Support",
	},
	"cinashop-supplier": {
		prefix: "supplier.",
		secret: "CINASHOP_SUPPLIER_OIDC_SECRET",
		name: "CinaShop Supplier",
	},
	"cinashop-admin": {
		prefix: "admin.",
		secret: "CINASHOP_ADMIN_OIDC_SECRET",
		name: "CinaShop Administration",
	},
	"cinashop-pc": {
		name: "CinaShop",
		prefix: "",
		secret: "CINASHOP_PC_OIDC_SECRET",
	},
	"cinashop-h5": {
		name: "CinaShop Mobile",
		prefix: "m.",
		secret: "CINASHOP_H5_OIDC_SECRET",
	},
} as const;

type Config = Pick<
	CloudflareBindings,
	| (typeof clients)[keyof typeof clients]["secret"]
	| "CINASHOP_ALERT_SECRET"
	| "CINASHOP_STAFF_ALERT_SECRET"
	| "CINASHOP_STATUS_SECRET"
> & { CINAAUTH_URL?: string };

/** Resolve only explicitly commissioned clients in the issuer's environment. */
export function shopClient(env: Config, id: string) {
	if (!Object.hasOwn(clients, id)) return;
	const root =
		env.CINAAUTH_URL === "https://auth.cinaseek.si"
			? "shop.cinaseek.si"
			: env.CINAAUTH_URL === "https://auth.staging.cinaseek.si"
				? "shop.staging.cinaseek.si"
				: null;
	const entry = clients[id as keyof typeof clients];
	const staff = id !== "cinashop-pc" && id !== "cinashop-h5";
	if (staff && root !== "shop.staging.cinaseek.si") return;
	const secret = env[entry.secret];
	if (
		!root ||
		!secret ||
		!/^cina_cs_[a-zA-Z0-9_-]{32,}$/.test(secret) ||
		Object.values(clients).some(
			(other) => other !== entry && env[other.secret] === secret,
		) ||
		env.CINASHOP_ALERT_SECRET === secret ||
		env.CINASHOP_STAFF_ALERT_SECRET === secret ||
		!env.CINASHOP_STATUS_SECRET ||
		env.CINASHOP_STATUS_SECRET.length < 32 ||
		env.CINASHOP_STATUS_SECRET === secret
	)
		return;
	const origin = `https://${entry.prefix}${root}`;
	return {
		id,
		staff,
		name: entry.name,
		origin,
		secret,
		redirect: `${origin}/_auth/oidc/callback`,
		logout: `${origin}/_auth/signed-out`,
		backchannel: `${origin}/_auth/oidc/backchannel-logout`,
	};
}

type ShopClient = NonNullable<ReturnType<typeof shopClient>>;
type Database = { query: (sql: string, values: unknown[]) => Promise<unknown> };

export function isShopId(id: string) {
	return id.startsWith("cinashop-");
}

const hash = (c: ShopClient) =>
	hashOidcClientSecret(c.secret.slice(ADMIN_OIDC_CLIENT_SECRET_PREFIX.length));

/** Never re-enable a suspended row or take over an existing developer client. */
export async function ensureShopClient(db: Database, c: ShopClient) {
	const result = await db.query(
		`INSERT INTO "oauthClient" (
			"id","clientId","clientSecret","disabled","skipConsent","enableEndSession",
			"subjectType","scopes","createdAt","updatedAt","name","uri","redirectUris",
			"postLogoutRedirectUris","backchannelLogoutUri","backchannelLogoutSessionRequired",
			"tokenEndpointAuthMethod","grantTypes","responseTypes","applicationType","requirePKCE","softwareId"
		) VALUES ($1,$2,$3,false,false,true,'public',$4,$5,$5,$6,$7,$8,$9,$10,true,
			'client_secret_basic',$11,$12,'web',true,$2)
		ON CONFLICT ("clientId") DO UPDATE SET
			"clientSecret"=EXCLUDED."clientSecret","updatedAt"=EXCLUDED."updatedAt"
		WHERE "oauthClient"."id"=EXCLUDED."id" AND "oauthClient"."disabled"=false
			AND "oauthClient"."userId" IS NULL AND "oauthClient"."referenceId" IS NULL
			AND "oauthClient"."softwareId"=EXCLUDED."softwareId" AND "oauthClient"."uri"=EXCLUDED."uri"
		RETURNING "id"`,
		[
			`${c.id}:first-party`,
			c.id,
			await hash(c),
			JSON.stringify(["openid", "email"]),
			new Date(),
			c.name,
			c.origin,
			JSON.stringify([c.redirect]),
			JSON.stringify([c.logout]),
			c.backchannel,
			JSON.stringify(["authorization_code"]),
			JSON.stringify(["code"]),
		],
	);
	if ((result as { rowCount?: number }).rowCount !== 1)
		throw new Error("Shop client unavailable");
}

type Client = {
	clientId: string;
	clientSecret?: string;
	disabled?: boolean;
	public?: boolean;
	requirePKCE?: boolean;
	tokenEndpointAuthMethod?: string;
	redirectUris?: string[];
	postLogoutRedirectUris?: string[];
	backchannelLogoutUri?: string;
	backchannelLogoutSessionRequired?: boolean;
	enableEndSession?: boolean;
	skipConsent?: boolean;
	subjectType?: string;
	softwareId?: string;
	grantTypes?: string[];
	userId?: string | null;
	referenceId?: string | null;
	scopes?: string[];
	clientDiscoveryId?: string | null;
};

/** Check the database policy again at both authorization and exchange. */
export async function authorizeShopClient(env: Config, client: Client) {
	const c = shopClient(env, client.clientId);
	const exact = (list: string[] | undefined, value: string) =>
		list?.length === 1 && list[0] === value;
	return (
		!!c &&
		!client.userId &&
		!client.referenceId &&
		!client.clientDiscoveryId &&
		client.disabled === false &&
		client.public !== true &&
		client.requirePKCE === true &&
		client.softwareId === c.id &&
		client.tokenEndpointAuthMethod === "client_secret_basic" &&
		client.subjectType === "public" &&
		client.skipConsent === false &&
		client.enableEndSession === true &&
		exact(client.redirectUris, c.redirect) &&
		exact(client.postLogoutRedirectUris, c.logout) &&
		exact(client.grantTypes, "authorization_code") &&
		client.backchannelLogoutUri === c.backchannel &&
		client.backchannelLogoutSessionRequired === true &&
		client.scopes?.length === 2 &&
		client.scopes.includes("openid") &&
		client.scopes.includes("email") &&
		client.clientSecret === (await hash(c))
	);
}

export const SHOP_STATUS_URL = "https://cinashop-status.internal/active";

/** Service binding only. Return no profile or credential data to the caller. */
export async function shopStatus(
	request: Request,
	env: CloudflareBindings,
	open = createDatabase,
) {
	let buyerHolds = false;
	const reply = (active: boolean, status = 200, grant?: string) =>
		Response.json(buyerHolds ? { active, buyerHolds, grant } : { active }, {
			status,
			headers: { "Cache-Control": "no-store" },
		});
	if (
		request.url !== SHOP_STATUS_URL ||
		request.method !== "POST" ||
		env.CINAAUTH_CUTOVER_STATE !== "live" ||
		!(await verifyBridgeSecret(
			request.headers.get("x-cinashop-secret"),
			env.CINASHOP_STATUS_SECRET,
		))
	)
		return reply(false, 403);
	const input = await request
		.json<{
			clientId?: unknown;
			sub?: unknown;
			sid?: unknown;
			buyerHolds?: unknown;
			buyerConsent?: unknown;
			marker?: unknown;
		}>()
		.catch(() => null);
	const valid = (value: unknown): value is string =>
		typeof value === "string" && /^[\w.-]{1,256}$/.test(value);
	if (
		!input ||
		!valid(input.clientId) ||
		!valid(input.sub) ||
		!valid(input.sid) ||
		!shopClient(env, input.clientId)
	)
		return reply(false, 400);
	const staff = shopClient(env, input.clientId)?.staff;
	if (!staff) {
		buyerHolds = env.CINASHOP_BUYER_HOLD_SECRET !== undefined;
		if (
			(input.buyerHolds === true) !== buyerHolds ||
			(input.buyerConsent === true) !== buyerHolds ||
			(buyerHolds &&
				input.marker !== undefined &&
				(typeof input.marker !== "string" ||
					!/^[1-9]\d{0,18}$/.test(input.marker))) ||
			(buyerHolds && !hasBuyerHolds(env))
		)
			return reply(false, 503);
	}
	const db = open(env);
	try {
		const result = await db.query<{ epoch?: string }>(
			`SELECT ${buyerHolds ? "v.epoch" : "1"} FROM "session" s JOIN "user" u ON u.id=s."userId"
			 JOIN "oauthConsent" a ON a."userId"=u.id AND a."clientId"=$1
			 JOIN "oauthClient" c ON c."clientId"=a."clientId"
			 ${
					buyerHolds
						? `JOIN cinashop_buyer.consent_version v
			   ON v.subject_hash=cinashop_buyer.subject(u.id) AND v.client=$1
			   AND ($5::bigint IS NULL OR v.withdrawn_order IS NULL OR v.withdrawn_order < $5::bigint)`
						: ""
				}
			 WHERE u.id=$2 AND s.id=$3 AND s."expiresAt" > CURRENT_TIMESTAMP
			 AND s."impersonatedBy" IS NULL AND u."isAnonymous" IS NOT TRUE
			 AND u."banned" IS NOT TRUE AND u."emailVerified"=true
			 AND c.disabled=false AND c.id=$4 AND a."referenceId" IS NULL
			 AND a.scopes::jsonb @> '["openid","email"]'::jsonb
			 ${
					staff
						? `AND u."twoFactorEnabled"=true AND EXISTS (
			     SELECT 1 FROM cinashop_staff.proof p JOIN "twoFactor" f
			       ON f.id=p.factor_id AND f."userId"=p.subject AND f.verified=true
			     WHERE p.sid=s.id AND p.subject=u.id AND p.client=$1 AND p.used_at IS NOT NULL
			       AND p.verified_at > CURRENT_TIMESTAMP - interval '8 hours')`
						: buyerHolds
							? `AND EXISTS (SELECT FROM cinashop_buyer.watch w
			     WHERE w.subject_hash=cinashop_buyer.subject(u.id) AND w.held_at IS NULL)`
							: ""
				} LIMIT 1`,
			[
				input.clientId,
				input.sub,
				input.sid,
				`${input.clientId}:first-party`,
				...(buyerHolds ? [input.marker ?? null] : []),
			],
		);
		return reply(
			result.rowCount === 1,
			200,
			buyerHolds ? result.rows[0]?.epoch : undefined,
		);
	} catch {
		return reply(false, 503);
	} finally {
		await db.end().catch(() => undefined);
	}
}

export const SHOP_ALERT_URL = "https://cinashop-status.internal/security-alert";
type AlertPayload = Extract<
	DeliveryMessage,
	{ kind: "cinashop-security" }
>["payload"];

function isAlertAction(value: unknown): value is AlertPayload["action"] {
	return (
		value === "link" ||
		value === "pause" ||
		value === "resume" ||
		value === "unlink" ||
		value === "device_revoke" ||
		value === "devices_revoke" ||
		value === "recover"
	);
}

function shopEvent(data: Record<string, unknown>, staff: boolean) {
	const { clientId, action } = data;
	if (staff) {
		if (
			(clientId === "cinashop-admin" ||
				clientId === "cinashop-kefu" ||
				clientId === "cinashop-supplier") &&
			(action === "approved" || action === "revoked")
		)
			return {
				clientId,
				message: (email: string, at: number): DeliveryMessage => ({
					kind: "cinashop-staff-security",
					payload: { email, at, clientId, action },
				}),
			};
	} else if (
		(clientId === "cinashop-pc" || clientId === "cinashop-h5") &&
		isAlertAction(action)
	) {
		return {
			clientId,
			message: (email: string, at: number): DeliveryMessage => ({
				kind: "cinashop-security",
				payload: { email, at, clientId, action },
			}),
		};
	}
}

/** A signed-out user can still receive a warning. Never accept a recipient from the shop. */
export async function shopAlert(
	request: Request,
	env: CloudflareBindings,
	open = createDatabase,
) {
	const reply = (status: number) =>
		Response.json(
			{ accepted: status === 200 },
			{ status, headers: { "Cache-Control": "no-store" } },
		);
	const staffHeader = "x-cinashop-staff-alert-secret";
	const buyerHeader = "x-cinashop-alert-secret";
	const staff = request.headers.has(staffHeader);
	const issuer: string = env.CINAAUTH_URL;
	const secret = staff
		? env.CINASHOP_STAFF_ALERT_SECRET
		: env.CINASHOP_ALERT_SECRET;
	if (
		request.url !== SHOP_ALERT_URL ||
		(staff &&
			(request.headers.has(buyerHeader) ||
				issuer !== "https://auth.staging.cinaseek.si" ||
				!secret ||
				!/^[\w-]{43}$/.test(secret))) ||
		(staff ? env.CINASHOP_ALERT_SECRET : env.CINASHOP_STAFF_ALERT_SECRET) ===
			secret ||
		request.method !== "POST" ||
		env.CINAAUTH_CUTOVER_STATE !== "live" ||
		!env.CINAAUTH_DELIVERY_SERVICE ||
		!env.CINAAUTH_DELIVERY_WEBHOOK_SECRET ||
		env.CINAAUTH_DELIVERY_WEBHOOK_SECRET.length < 32 ||
		!secret ||
		[
			env.CINASHOP_PC_OIDC_SECRET,
			env.CINASHOP_H5_OIDC_SECRET,
			env.CINASHOP_KEFU_OIDC_SECRET,
			env.CINASHOP_SUPPLIER_OIDC_SECRET,
			env.CINASHOP_ADMIN_OIDC_SECRET,
			env.CINASHOP_STATUS_SECRET,
			env.CINAAUTH_DELIVERY_WEBHOOK_SECRET,
			env.CINAAUTH_SECRET,
		].includes(secret) ||
		!(await verifyBridgeSecret(
			request.headers.get(staff ? staffHeader : buyerHeader),
			secret,
		))
	)
		return reply(403);

	const data = await request.json<Record<string, unknown>>().catch(() => null);
	const now = Math.floor(Date.now() / 1000);
	const event = data && shopEvent(data, staff);
	if (
		!data ||
		!event ||
		Object.keys(data).length !== 6 ||
		data.issuer !== issuer ||
		!shopClient(env, event.clientId) ||
		typeof data.id !== "string" ||
		!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
			data.id,
		) ||
		typeof data.subjectHash !== "string" ||
		!/^[\w-]{43}$/.test(data.subjectHash) ||
		typeof data.at !== "number" ||
		!Number.isSafeInteger(data.at) ||
		data.at <= now - 86400 ||
		data.at > now + 60
	)
		return reply(400);

	let db: ReturnType<typeof open> | undefined;
	try {
		db = open(env);
		// PC and H5 use the same public sub. A recovery action can originate on
		// the other device, but at least one commissioned consent must remain.
		// Staff notices require consent for the exact role.
		const allowed = staff
			? [event.clientId]
			: ["cinashop-pc", "cinashop-h5"].filter((client) =>
					shopClient(env, client),
				);
		const result = await db.query<{ email: string }>(
			`SELECT DISTINCT u.id, u.email FROM "oauthConsent" a
			 JOIN "oauthClient" c ON c."clientId"=a."clientId"
			 JOIN "user" u ON u.id=a."userId"
			 WHERE a."clientId"=ANY($1::text[]) AND c.disabled=false
			 AND c.id=a."clientId"||':first-party' AND c."softwareId"=a."clientId"
			 AND c."userId" IS NULL AND c."referenceId" IS NULL AND a."referenceId" IS NULL
			 AND a.scopes::jsonb @> '["openid","email"]'::jsonb
			 AND u."isAnonymous" IS NOT TRUE AND u.banned IS NOT TRUE AND u."emailVerified"=true
			 AND rtrim(translate(encode(sha256(convert_to(u.id, 'UTF8')), 'base64'), '+/', '-_'), '=')=$2
			 LIMIT 2`,
			[allowed, data.subjectHash],
		);
		const email = result.rows[0]?.email;
		if (
			result.rowCount !== 1 ||
			!email ||
			email.length > 320 ||
			!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) ||
			(/^phone-/i.test(email) &&
				email.toLowerCase().endsWith("@" + new URL(env.CINAAUTH_URL).hostname))
		)
			return reply(409);
		await deliverToWebhook(env, event.message(email, data.at), {
			id: (staff ? "cinashop-staff-" : "cinashop-") + data.id,
		});
		return reply(200);
	} catch {
		return reply(503);
	} finally {
		await db?.end().catch(() => undefined);
	}
}
