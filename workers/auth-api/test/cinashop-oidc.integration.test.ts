import type { SQLInputValue } from "node:sqlite";
import { DatabaseSync } from "node:sqlite";
import type { oauthProvider } from "@cinaauth/oauth-provider";
import { generateCodeChallenge } from "cinaauth/oauth2";
import type { jwt } from "cinaauth/plugins/jwt";
import { getTestInstance } from "cinaauth/test";
import { describe, expect, it, vi } from "vitest";
import {
	ensureShopClient,
	SHOP_ALERT_URL,
	SHOP_STATUS_URL,
	shopAlert,
	shopClient,
	shopStatus,
} from "../src/cinashop-oidc";
import { createAuthPlugins } from "../src/plugins";
import { makeOriginEnv } from "./origin-test-env";

const env = makeOriginEnv({
	CINASHOP_PC_OIDC_SECRET: "cina_cs_pc-" + "a".repeat(40),
	CINASHOP_H5_OIDC_SECRET: "cina_cs_h5-" + "b".repeat(40),
	CINASHOP_STATUS_SECRET: "s".repeat(44),
	CINAAUTH_CUTOVER_STATE: "live",
});

describe("CinaShop staff commissioning", () => {
	const secrets = {
		CINASHOP_KEFU_OIDC_SECRET: "cina_cs_" + "k".repeat(40),
		CINASHOP_SUPPLIER_OIDC_SECRET: "cina_cs_" + "s".repeat(40),
		CINASHOP_ADMIN_OIDC_SECRET: "cina_cs_" + "a".repeat(40),
	};
	const staging = {
		...env,
		...secrets,
		CINAAUTH_URL: "https://auth.staging.cinaseek.si",
	};
	it.each(["kefu", "supplier", "admin"])(
		"accepts %s only with its staging origin and a dedicated secret",
		(role) => {
			const id = "cinashop-" + role;
			const candidate = shopClient(staging, id);
			expect(candidate?.staff).toBe(true);
			expect(candidate?.redirect).toBe(
				"https://" + role + ".shop.staging.cinaseek.si/_auth/oidc/callback",
			);
			expect(
				shopClient(
					{ ...staging, CINAAUTH_URL: "https://auth.cinaseek.si" },
					id,
				),
			).toBeUndefined();
			expect(
				shopClient({ ...env, CINAAUTH_URL: staging.CINAAUTH_URL }, id),
			).toBeUndefined();
			expect(
				shopClient(
					{ ...staging, CINASHOP_PC_OIDC_SECRET: candidate?.secret },
					id,
				),
			).toBeUndefined();
			expect(
				shopClient(
					{ ...staging, CINASHOP_STATUS_SECRET: candidate?.secret },
					id,
				),
			).toBeUndefined();
			expect(
				shopClient(
					{ ...staging, CINASHOP_ALERT_SECRET: candidate?.secret },
					id,
				),
			).toBeUndefined();
		},
	);
	it("separates staff credentials, issuer and event types before database access", async () => {
		const secret = "n".repeat(43);
		const buyerSecret = "b".repeat(43);
		const staff = { "x-cinashop-staff-alert-secret": secret };
		const buyer = { "x-cinashop-alert-secret": buyerSecret };
		const open = vi.fn((): never => {
			throw Error("unexpected database access");
		});
		const invoke = (
			extra = {},
			headers: Record<string, string> = staff,
			overrides = {},
		) =>
			shopAlert(
				new Request(SHOP_ALERT_URL, {
					method: "POST",
					headers,
					body: JSON.stringify({
						id: crypto.randomUUID(),
						clientId: "cinashop-kefu",
						subjectHash: "x".repeat(43),
						at: Math.floor(Date.now() / 1000),
						action: "revoked",
						issuer: staging.CINAAUTH_URL,
						...extra,
					}),
				}),
				{
					...staging,
					CINASHOP_ALERT_SECRET: buyerSecret,
					CINASHOP_STAFF_ALERT_SECRET: secret,
					CINAAUTH_DELIVERY_WEBHOOK_SECRET: "d".repeat(43),
					CINAAUTH_DELIVERY_SERVICE: {
						fetch: vi.fn(),
					} as unknown as typeof env.CINAAUTH_DELIVERY_SERVICE,
					...overrides,
				},
				open,
			);
		for (const override of [
			{ CINASHOP_ALERT_SECRET: secret },
			{ CINASHOP_STATUS_SECRET: secret },
			{ CINAAUTH_DELIVERY_WEBHOOK_SECRET: secret },
			{ CINAAUTH_URL: "https://auth.cinaseek.si" },
			{ CINASHOP_STAFF_ALERT_SECRET: undefined },
			{ CINAAUTH_CUTOVER_STATE: "maintenance" },
		])
			expect((await invoke({}, staff, override)).status).toBe(403);
		expect((await invoke({}, { ...staff, ...buyer })).status).toBe(403);
		expect(
			(await invoke({}, { "x-cinashop-staff-alert-secret": buyerSecret }))
				.status,
		).toBe(403);
		expect((await invoke({}, buyer)).status).toBe(400);
		for (const extra of [
			{ email: "other@example.com" },
			{ clientId: "cinashop-h5" },
			{ action: "link" },
			{ action: "pause", clientId: "cinashop-pc" },
			{ issuer: "https://auth.cinaseek.si" },
			{ at: 0 },
			{ subjectHash: "" },
		])
			expect((await invoke(extra)).status).toBe(400);
		expect(open).not.toHaveBeenCalled();
	});
});

/** @see https://openid.net/specs/openid-connect-core-1_0.html#CodeFlowAuth */
describe("CinaShop first-party buyer clients", () => {
	it("only accepts security events over a separately authenticated private binding", async () => {
		const secret = "t".repeat(43);
		const config = makeOriginEnv({
			...env,
			CINASHOP_ALERT_SECRET: secret,
			CINAAUTH_DELIVERY_WEBHOOK_SECRET: "d".repeat(43),
			CINAAUTH_DELIVERY_WEBHOOK_URL: "https://delivery.invalid/send",
			CINAAUTH_DELIVERY_SERVICE: {
				fetch: vi.fn(),
			} as unknown as typeof env.CINAAUTH_DELIVERY_SERVICE,
		});
		const open = vi.fn((): never => {
			throw Error("unexpected database access");
		});
		const invoke = (
			extra = {},
			key = secret,
			url = SHOP_ALERT_URL,
			bindings = config,
		) =>
			shopAlert(
				new Request(url, {
					method: "POST",
					headers: {
						"x-cinashop-alert-secret": key,
						"content-type": "application/json",
					},
					body: JSON.stringify({
						action: "pause",
						at: Math.floor(Date.now() / 1000),
						issuer: env.CINAAUTH_URL,
						subjectHash: "x".repeat(43),
						clientId: "cinashop-pc",
						id: crypto.randomUUID(),
						...extra,
					}),
				}),
				bindings,
				open,
			);
		expect((await invoke({}, env.CINASHOP_STATUS_SECRET)).status).toBe(403);
		expect(
			(await invoke({}, secret, env.CINAAUTH_URL + "/security-alert")).status,
		).toBe(403);
		expect(
			(
				await invoke({}, secret, SHOP_ALERT_URL, {
					...config,
					CINASHOP_STATUS_SECRET: secret,
				})
			).status,
		).toBe(403);
		expect(
			(
				await invoke({}, secret, SHOP_ALERT_URL, {
					...config,
					CINAAUTH_DELIVERY_SERVICE: undefined,
				} as unknown as typeof config)
			).status,
		).toBe(403);
		for (const extra of [
			{ email: "attacker@example.com" },
			{ action: "login" },
			{ clientId: "cinashop-admin" },
			{ issuer: "https://auth.staging.cinaseek.si" },
			{ at: 0 },
			{ id: "fake" },
			{ subjectHash: "" },
		])
			expect((await invoke(extra)).status).toBe(400);
		expect(open).not.toHaveBeenCalled();
	});

	it("keeps uncommissioned, shared-secret and staff clients disabled", async () => {
		expect(shopClient(makeOriginEnv(), "cinashop-pc")).toBeUndefined();
		expect(shopClient(env, "cinashop-admin")).toBeUndefined();
		expect(
			shopClient(
				{ ...env, CINASHOP_PC_OIDC_SECRET: env.CINASHOP_H5_OIDC_SECRET },
				"cinashop-h5",
			),
		).toBeUndefined();
		expect(
			shopClient(
				{ ...env, CINAAUTH_URL: "https://auth.staging.cinaseek.si" },
				"cinashop-h5",
			)?.origin,
		).toBe("https://m.shop.staging.cinaseek.si");
		for (const url of [SHOP_STATUS_URL, "https://auth.cinaseek.si/active"]) {
			expect(
				(await shopStatus(new Request(url, { method: "POST" }), env)).status,
			).toBe(403);
		}
	});
	it("obtains separate PC and H5 consent, codes, audiences and the same verified public subject", async () => {
		const plugins = createAuthPlugins(env);
		const provider = plugins.find(
			(p): p is ReturnType<typeof oauthProvider> => p.id === "oauth-provider",
		)!;
		const signing = plugins.find(
			(p): p is ReturnType<typeof jwt> => p.id === "jwt",
		)!;
		const { auth, signInWithTestUser, testUser } = await getTestInstance({
			baseURL: env.CINAAUTH_URL,
			advanced: { useSecureCookies: false },
			plugins: [signing, provider],
		});
		const context = await auth.$context;
		await context.adapter.update({
			model: "user",
			where: [{ field: "email", value: testUser.email }],
			update: { emailVerified: true },
		});
		const { headers, user } = await signInWithTestUser();
		const session = await auth.api.getSession({ headers });
		const database = auth.options.database;
		if (!(database instanceof DatabaseSync))
			throw new Error("Expected isolated SQLite");
		const query = async (sql: string, values: unknown[]) => {
			const rows = database
				.prepare(sql)
				.all(
					Object.fromEntries(
						values.map((v, i) => [
							"$" + (i + 1),
							v instanceof Date ? v.toISOString() : (v as SQLInputValue),
						]),
					),
				);
			return { rowCount: rows.length };
		};
		const replay: Array<() => Promise<Response>> = [];
		for (const id of ["cinashop-pc", "cinashop-h5"]) {
			const client = shopClient(env, id)!;
			await ensureShopClient({ query }, client);
			await ensureShopClient({ query }, client);
			const verifier =
				"unique-shop-pkce-verifier-with-at-least-43-characters-" + id;
			const params = new URLSearchParams({
				client_id: id,
				redirect_uri: client.redirect,
				response_type: "code",
				scope: "openid email",
				state: "test-state-" + id,
				nonce: "test-nonce-" + id,
				code_challenge_method: "S256",
				code_challenge: await generateCodeChallenge(verifier),
			});
			const call = (path: string, init: RequestInit) =>
				auth.handler(new Request(env.CINAAUTH_URL + "/api/auth/" + path, init));
			const res = await call("oauth2/authorize?" + params, { headers });
			expect(res.status, await res.clone().text()).toBe(302);
			const location = new URL(res.headers.get("location")!);
			expect(
				location.origin + location.pathname,
				location.searchParams.get("error_description") ?? "",
			).toBe(env.CINAAUTH_ACCOUNT_ORIGIN + "/oauth/consent");
			const accept = new Headers(headers);
			accept.set("content-type", "application/json");
			const approval = await call("oauth2/consent", {
				method: "POST",
				headers: accept,
				body: JSON.stringify({
					accept: true,
					oauth_query: location.searchParams.toString(),
				}),
			});
			expect(approval.status, await approval.clone().text()).toBe(200);
			const callback = new URL(
				((await approval.json()) as { url: string }).url,
			);
			expect(callback.origin + callback.pathname).toBe(client.redirect);
			expect(callback.searchParams.get("iss")).toBe(env.CINAAUTH_URL);
			expect(callback.searchParams.get("state")).toBe("test-state-" + id);
			const exchange = () =>
				call("oauth2/token", {
					method: "POST",
					headers: {
						authorization: "Basic " + btoa(id + ":" + client.secret),
						"content-type": "application/x-www-form-urlencoded",
					},
					body: new URLSearchParams({
						grant_type: "authorization_code",
						code: callback.searchParams.get("code")!,
						redirect_uri: client.redirect,
						code_verifier: verifier,
					}),
				});
			const response = await exchange();
			expect(
				response.status,
				response.status === 200 ? "" : await response.clone().text(),
			).toBe(200);
			const tokens = (await response.json()) as {
				id_token: string;
				access_token: string;
				refresh_token?: string;
			};
			expect(tokens.refresh_token).toBeUndefined();
			const claims = JSON.parse(
				Buffer.from(tokens.id_token.split(".")[1]!, "base64url").toString(
					"utf8",
				),
			);
			expect(claims).toMatchObject({
				iss: env.CINAAUTH_URL,
				sub: user.id,
				aud: id,
				nonce: "test-nonce-" + id,
				sid: session!.session.id,
				auth_time: expect.any(Number),
				email_verified: true,
				acr: "0",
			});
			const info = await call("oauth2/userinfo", {
				headers: { authorization: "Bearer " + tokens.access_token },
			});
			expect(await info.json()).toMatchObject({
				sub: user.id,
				email: testUser.email,
			});
			// Code reuse deliberately destroys the grant, so replay only after
			// verifying both live grant notifications.
			replay.push(exchange);
			const consent = database
				.prepare(
					'SELECT scopes FROM "oauthConsent" WHERE "clientId"=? AND "userId"=?',
				)
				.get(id, user.id);
			expect(JSON.parse(String(consent?.scopes)).sort()).toEqual([
				"email",
				"openid",
			]);
			database
				.prepare('UPDATE "oauthClient" SET "disabled"=true WHERE "clientId"=?')
				.run(id);
			await expect(ensureShopClient({ query }, client)).rejects.toThrow(
				"Shop client unavailable",
			);
			database
				.prepare('UPDATE "oauthClient" SET "disabled"=false WHERE "clientId"=?')
				.run(id);
		}
		expect(
			database
				.prepare(
					'SELECT "clientId" FROM "oauthAccessToken" WHERE "sessionId"=?',
				)
				.all(session!.session.id),
		).toHaveLength(2);
		const mobile = shopClient(env, "cinashop-h5")!;
		const endpoint = env.CINAAUTH_URL + "/api/auth/oauth2/end-session";
		const html = new Headers(headers);
		html.set("accept", "text/html");
		const page = await auth.handler(
			new Request(
				endpoint +
					"?" +
					new URLSearchParams({
						client_id: mobile.id,
						post_logout_redirect_uri: mobile.logout,
					}),
				{ headers: html },
			),
		);
		expect(page.status).toBe(200);
		expect(await page.text()).toContain("data-oidc-logout-confirmation");
		const cookie = page.headers
			.get("set-cookie")!
			.match(/([a-zA-Z0-9._-]+[.]oauth_logout_confirmation=[^;,]+)/);
		expect(cookie).toBeTruthy();
		html.set("cookie", html.get("cookie") + "; " + cookie![1]);
		html.set("origin", env.CINAAUTH_URL);
		html.set("content-type", "application/x-www-form-urlencoded");
		const notifications = new Map<string, Record<string, unknown>>();
		const notify = vi
			.spyOn(globalThis, "fetch")
			.mockImplementation(async (url, init) => {
				const value = new URLSearchParams(String(init?.body)).get(
					"logout_token",
				)!;
				const parts = value.split(".");
				expect(
					JSON.parse(atob(parts[0]!.replace(/-/g, "+").replace(/_/g, "/"))),
				).toMatchObject({ alg: "ES256", typ: "logout+jwt" });
				notifications.set(
					String(url),
					JSON.parse(atob(parts[1]!.replace(/-/g, "+").replace(/_/g, "/"))),
				);
				return new Response(null, { status: 200 });
			});
		try {
			const result = await auth.handler(
				new Request(endpoint + "/confirm", {
					method: "POST",
					headers: html,
					body: new URLSearchParams({ action: "confirm" }),
				}),
			);
			expect(result.headers.get("location")).toBe(mobile.logout);
			expect(await auth.api.getSession({ headers })).toBeNull();
			await vi.waitFor(() => expect(notify).toHaveBeenCalledTimes(2), {
				timeout: 1500,
			});
			for (const id of ["cinashop-pc", "cinashop-h5"]) {
				expect(
					notifications.get(shopClient(env, id)!.backchannel),
				).toMatchObject({
					iss: env.CINAAUTH_URL,
					aud: id,
					sub: user.id,
					sid: session!.session.id,
				});
			}
		} finally {
			notify.mockRestore();
		}
		for (const retry of replay) expect((await retry()).ok).toBe(false);
	});
});
