import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { middleware } from "../middleware";
import { dashboardMessages } from "./dashboard-i18n";
import {
	homeMessages,
	resolveLocale,
	SUPPORTED_LOCALES,
	withName,
} from "./i18n";
import { resolveOAuthConsentScopes } from "./oauth-consent-scopes";
import { formatSecurityDate } from "./security-center";

describe("account authorization locale", () => {
	it("uses explicit choices before OIDC hints and handles Chinese scripts", () => {
		expect(
			resolveLocale({
				cookieLocale: "en",
				uiLocales: "zh-TW",
				acceptLanguage: "zh-CN",
			}),
		).toBe("en");
		expect(
			resolveLocale({ uiLocales: "fr zh-TW en", acceptLanguage: "zh-CN" }),
		).toBe("zh-TW");
		expect(
			resolveLocale({ uiLocales: "ZH-en", acceptLanguage: "zh-Hans-HK" }),
		).toBe("zh-CN");
		for (const acceptLanguage of [
			"zh-TW",
			"zh-Hant",
			"zh-Hant-HK",
			"zh-HK",
			"zh-MO",
			"en;q=0,zh-Hant-TW",
		]) {
			expect(resolveLocale({ acceptLanguage })).toBe("zh-TW");
		}
		expect(
			resolveLocale({ cookieLocale: "zh-TW", acceptLanguage: "en-US" }),
		).toBe("zh-TW");
	});

	it("forwards only short language hints on authorization pages without rewriting the request or persisting a cookie", () => {
		for (const route of [
			"/sign-in",
			"/oauth/select-account",
			"/oauth/consent",
			"/two-factor/backup",
			"/",
		]) {
			const request = new NextRequest(
				`https://accounts.auth.cinaseek.si${route}?ui_locales=zh-TW+en&state=a%2Bb&sig=123`,
				{ headers: { "x-accounts-ui-locales": "en" } },
			);
			const url = request.url;
			const response = middleware(request);
			expect(
				response.headers.get("x-middleware-request-x-accounts-ui-locales"),
			).toBe(route === "/" ? null : "zh-TW en");
			expect(response.headers.has("set-cookie")).toBe(false);
			expect(request.url).toBe(url);
		}
	});

	it("keeps every key and interpolation placeholder in all three languages", () => {
		for (const dictionary of [homeMessages, dashboardMessages]) {
			const signature = (messages: Record<string, string>) =>
				Object.entries(messages)
					.map(([key, text]) => [key, text.match(/\{[^}]+\}/g)?.sort() ?? []])
					.sort();
			for (const locale of SUPPORTED_LOCALES) {
				expect(signature(dictionary[locale])).toEqual(signature(dictionary.en));
				expect(
					Object.values(dictionary[locale]).every(
						(text) => text.trim().length > 0,
					),
				).toBe(true);
			}
		}
		expect(homeMessages["zh-TW"].sendSignInCode).toContain("登入驗證碼");
		expect(homeMessages["zh-TW"].backupTitle).toContain("備用碼");
		expect(dashboardMessages["zh-TW"].navigationLabel).toContain("帳戶");
		expect(formatSecurityDate("2026-03-02T00:00:00Z", "zh-TW")).toContain(
			"UTC",
		);
	});

	it("renders permission explanations without hiding unknown scopes or interpreting names", () => {
		const [id, email, custom] = resolveOAuthConsentScopes(
			"openid email x:extra",
			"zh-TW",
		);
		expect(id?.label).toBe("驗證身分");
		expect(email?.description).toContain("驗證狀態");
		expect(custom).toEqual({ scope: "x:extra", label: "x:extra" });
		expect(withName(homeMessages["zh-TW"].authorize, "Shop $&")).toContain(
			"Shop $&",
		);
	});
});
