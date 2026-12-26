import { describe, expect, it } from "vitest";
import wrangler from "../wrangler.json";
import { handleRequest } from "./worker";

const productionProfile = {
	environment: "production",
	applicationOrigin: "https://oidc-demo.auth.cinaseek.si",
	issuer: "https://auth.cinaseek.si",
	accountOrigin: "https://accounts.auth.cinaseek.si",
	clientId: "cinaauth-oidc-demo",
} as const;

const stagingProfile = {
	environment: "staging",
	applicationOrigin: "https://oidc-demo-staging.example.com",
	issuer: "https://auth-staging.example.com",
	accountOrigin: "https://accounts-staging.example.com",
	clientId: "cinaauth-oidc-demo-staging",
} as const;

describe("OIDC demo asset worker", () => {
	/**
	 * @see https://github.com/cinagroup/cinaauth/blob/main/workers/auth-api/DEPLOYMENT.md#production-domain-migration
	 */
	it("redirects only the old production landing page and drops stale parameters", async () => {
		const legacy = "https://oidc-demo.cinaseek.si";
		const get = (
			path: string,
			profile:
				| typeof productionProfile
				| typeof stagingProfile = productionProfile,
			method = "GET",
		) =>
			handleRequest(
				new Request(legacy + path, { method }),
				async () => new Response("unused"),
				profile,
			);
		const response = await get("/?state=old");
		expect(response.status).toBe(307);
		expect(response.headers.get("location")).toBe(
			"https://oidc-demo.auth.cinaseek.si/",
		);
		expect(response.headers.get("cache-control")).toBe("no-store");
		for (const rejected of [
			await get("/callback?code=old"),
			await get("/config.json"),
			await get("/", stagingProfile),
			await get("/", productionProfile, "POST"),
		]) {
			expect(rejected.status).toBe(421);
			expect(rejected.headers.has("location")).toBe(false);
		}
	});

	it("keeps the production profile explicit in tracked Worker config", () => {
		expect(wrangler.routes).toEqual([
			{ pattern: "oidc-demo.auth.cinaseek.si", custom_domain: true },
			{ pattern: "oidc-demo.cinaseek.si", custom_domain: true },
		]);
		expect(wrangler.vars).toEqual({
			CINAAUTH_OIDC_DEMO_ENVIRONMENT: "production",
			CINAAUTH_OIDC_DEMO_ORIGIN: productionProfile.applicationOrigin,
			CINAAUTH_URL: productionProfile.issuer,
			CINAAUTH_ACCOUNT_ORIGIN: productionProfile.accountOrigin,
			CINAAUTH_OIDC_DEMO_CLIENT_ID: productionProfile.clientId,
		});
		expect(wrangler).not.toHaveProperty("env.staging");
	});

	it("publishes non-secret runtime configuration", async () => {
		const response = await handleRequest(
			new Request("https://oidc-demo.auth.cinaseek.si/config.json"),
			async () => new Response("unused"),
			productionProfile,
		);

		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		await expect(response.json()).resolves.toMatchObject({
			issuer: "https://auth.cinaseek.si",
			clientId: "cinaauth-oidc-demo",
			redirectUri: "https://oidc-demo.auth.cinaseek.si/callback",
		});
	});

	it("adds security headers to SPA assets", async () => {
		const response = await handleRequest(
			new Request("https://oidc-demo.auth.cinaseek.si/dashboard"),
			async () =>
				new Response("<!doctype html>", {
					headers: { "Content-Type": "text/html" },
				}),
			productionProfile,
		);

		expect(response.headers.get("Content-Security-Policy")).toContain(
			"frame-ancestors 'none'",
		);
		expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
		expect(response.headers.get("Cache-Control")).toBe("no-cache");
	});

	it("derives staging config and CSP from the same validated profile", async () => {
		const response = await handleRequest(
			new Request("https://oidc-demo-staging.example.com/config.json"),
			async () => new Response("unused"),
			stagingProfile,
		);

		await expect(response.json()).resolves.toMatchObject({
			issuer: stagingProfile.issuer,
			clientId: stagingProfile.clientId,
			redirectUri: `${stagingProfile.applicationOrigin}/callback`,
		});
		const csp = response.headers.get("Content-Security-Policy") || "";
		expect(csp).toContain(`connect-src 'self' ${stagingProfile.issuer}`);
		expect(csp).toContain(
			`form-action 'self' ${stagingProfile.issuer} ${stagingProfile.accountOrigin}`,
		);
		expect(csp).not.toContain("auth.cinaseek.si");
		expect(csp).not.toContain("accounts.auth.cinaseek.si");
	});

	it("fails closed before fetching assets when the profile is absent", async () => {
		let assetFetched = false;
		const response = await handleRequest(
			new Request("https://oidc-demo-staging.example.com/"),
			async () => {
				assetFetched = true;
				return new Response("should not be served");
			},
			undefined,
		);

		expect(response.status).toBe(503);
		expect(assetFetched).toBe(false);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		await expect(response.json()).resolves.toEqual({
			error: "OIDC acceptance profile is invalid",
		});
	});

	it("does not serve a valid profile on a different origin", async () => {
		const response = await handleRequest(
			new Request("https://unexpected.example.com/"),
			async () => new Response("should not be served"),
			stagingProfile,
		);

		expect(response.status).toBe(421);
	});
});
