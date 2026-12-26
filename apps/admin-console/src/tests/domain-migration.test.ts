// @vitest-environment node
import { NextRequest } from "next/server";
import { expect, it } from "vitest";
import { middleware } from "../middleware";

/**
 * @see https://github.com/cinagroup/cinaauth/blob/main/workers/auth-api/DEPLOYMENT.md#production-domain-migration
 */
it("redirects old Admin pages before login and refuses old callbacks or mutations", async () => {
	const legacy = "https://admin.cinaseek.si";
	const response = await middleware(
		new NextRequest(`${legacy}/users?page=2`, { method: "HEAD" }),
	);
	expect(response.status).toBe(307);
	expect(response.headers.get("location")).toBe(
		"https://admin.auth.cinaseek.si/users?page=2",
	);
	expect(response.headers.get("cache-control")).toBe("no-store");
	for (const request of [
		new NextRequest(`${legacy}/api/auth/oidc/callback?code=old`),
		new NextRequest(`${legacy}/login`, { method: "POST" }),
	]) {
		const rejected = await middleware(request);
		expect(rejected.status).toBe(421);
		expect(rejected.headers.has("location")).toBe(false);
	}
	const login = await middleware(
		new NextRequest("https://admin.auth.cinaseek.si/users"),
	);
	expect(login.headers.get("location")).toBe(
		"https://admin.auth.cinaseek.si/login?callbackURL=%2Fusers",
	);
});
