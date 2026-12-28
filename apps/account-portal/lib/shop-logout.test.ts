import { describe, expect, it } from "vitest";
import { shopLogoutPage } from "./shop-logout";

const issuer = "https://auth.staging.cinaseek.si";
const shop = "https://m.shop.staging.cinaseek.si";
const target = shop + "/_auth/signed-out";
const action = "/api/auth/oauth2/end-session/confirm";
const policy = `default-src 'none'; form-action 'self' ${shop}; base-uri 'none'; frame-ancestors 'none'`;
const cookie =
	"__Secure-cinaauth.oauth_logout_confirmation=sample; Path=" +
	action +
	"; Secure; HttpOnly";
const sample = () => {
	const url = new URL(
		"https://accounts.staging.cinaseek.si/api/auth/oauth2/end-session",
	);
	url.searchParams.set("client_id", "cinashop-h5");
	url.searchParams.set("post_logout_redirect_uri", target);
	url.searchParams.set("ui_locales", "zh-TW");
	const response = new Response(
		`<form method="post" data-oidc-logout-confirmation action="${action}"></form>`,
		{
			headers: {
				"Content-Type": "text/html; charset=utf-8",
				"Cache-Control": "no-store",
				"Set-Cookie": cookie,
				"Content-Security-Policy": policy,
			},
		},
	);
	return { url, response };
};

describe("Shop sign-out presentation", () => {
	it.each([
		["zh-CN", "light", "同时退出 CinaAuth？", "light"],
		[undefined, "dark", "同時登出 CinaAuth？", "dark"],
		["en", "system", "Sign out of CinaAuth too?", "light dark"],
	])(
		"respects the portal locale %s and theme %s and preserves the provider's form and cookie",
		async (locale, theme, title, scheme) => {
			const { url, response } = sample();
			const result = await shopLogoutPage(new Request(url), response, {
				issuer,
				locale,
				theme,
			});
			const body = await result.text();
			expect(body).toContain(`<h1>${title}</h1>`);
			expect(body).toContain(`color-scheme:${scheme};`);
			expect(body).toContain(`action="${action}"`);
			expect(body).toContain(`href="${target}"`);
			expect(body).not.toContain("script");
			expect(result.headers.get("cache-control")).toBe("no-store");
			expect(result.headers.getSetCookie()).toEqual([cookie]);
			const nonce = body.match(/<style nonce="([a-f0-9]+)">/)?.[1];
			expect(nonce).toHaveLength(32);
			expect(result.headers.get("content-security-policy")).toBe(
				`${policy}; style-src 'nonce-${nonce}'`,
			);
		},
	);
	it.each([
		"extra",
		"mismatched",
		"duplicate",
		"different issuer",
		"hint",
		"cookie",
		"policy",
		"form",
		"path",
		"post",
		"error",
	])("preserves the upstream response for %s", async (kind) => {
		const { url, response } = sample();
		if (kind === "extra") url.searchParams.set("state", "abc");
		if (kind === "mismatched")
			url.searchParams.set("post_logout_redirect_uri", "https://example.test");
		if (kind === "duplicate")
			url.searchParams.append("client_id", "cinashop-pc");
		if (kind === "hint") url.searchParams.set("id_token_hint", "hint");
		if (kind === "policy")
			response.headers.set("Content-Security-Policy", "default-src 'none'");
		if (kind === "cookie") response.headers.delete("set-cookie");
		if (kind === "path") url.pathname = action;
		const raw =
			kind === "form" || kind === "error"
				? new Response("provider error", {
						headers: response.headers,
						status: kind === "error" ? 400 : 200,
					})
				: response;
		const result = await shopLogoutPage(
			new Request(url, { method: kind === "post" ? "POST" : "GET" }),
			raw,
			{
				issuer:
					kind === "different issuer" ? "https://auth.cinaseek.si" : issuer,
			},
		);
		expect(result).toBe(raw);
		expect(result.bodyUsed).toBe(false);
	});
});
