import { resolveLocale } from "./i18n";

const messages = {
	"zh-CN": {
		title: "同时退出 CinaAuth？",
		detail:
			"继续将结束本次 CinaAuth 登录。使用这次登录的其他商城会话也会退出。",
		confirm: "退出 CinaAuth",
		cancel: "保留 CinaAuth 登录，返回商城",
	},
	"zh-TW": {
		title: "同時登出 CinaAuth？",
		detail:
			"繼續將結束這次 CinaAuth 登入。使用這次登入的其他商城工作階段也會登出。",
		confirm: "登出 CinaAuth",
		cancel: "保持 CinaAuth 登入，返回商城",
	},
	en: {
		title: "Sign out of CinaAuth too?",
		detail:
			"Continuing will end this CinaAuth session and sign you out of other shop sessions that use it.",
		confirm: "Sign out of CinaAuth",
		cancel: "Stay signed in to CinaAuth and return to the shop",
	},
};

type Preferences = { issuer: string | null; locale?: string; theme?: string };

/** Localize only the provider's signed, no-hint confirmation for a registered shop client. */
export async function shopLogoutPage(
	request: Request,
	response: Response,
	prefs: Preferences,
) {
	const url = new URL(request.url);
	const query = url.searchParams;
	const zone =
		prefs.issuer === "https://auth.staging.cinaseek.si"
			? "staging.cinaseek.si"
			: prefs.issuer === "https://auth.cinaseek.si"
				? "cinaseek.si"
				: null;
	const client = query.get("client_id");
	if (
		!zone ||
		request.method !== "GET" ||
		url.pathname !== "/api/auth/oauth2/end-session" ||
		(client !== "cinashop-pc" && client !== "cinashop-h5") ||
		[...query.keys()].some(
			(key) =>
				!["client_id", "post_logout_redirect_uri", "ui_locales"].includes(
					key,
				) || query.getAll(key).length !== 1,
		)
	)
		return response;
	const origin = `https://${client === "cinashop-h5" ? "m." : ""}shop.${zone}`;
	const target = origin + "/_auth/signed-out";
	const policy = response.headers.get("content-security-policy");
	if (
		query.get("post_logout_redirect_uri") !== target ||
		response.status !== 200 ||
		!response.headers.get("content-type")?.startsWith("text/html") ||
		!policy?.includes(`form-action 'self' ${origin};`) ||
		!response.headers
			.getSetCookie?.()
			.some((cookie) =>
				/^[^=;]+\.oauth_logout_confirmation=[^;]+;/.test(cookie),
			)
	)
		return response;
	const body = await response.clone().text();
	const action = "/api/auth/oauth2/end-session/confirm";
	if (
		!body.includes(
			`<form method="post" data-oidc-logout-confirmation action="${action}">`,
		)
	)
		return response;
	const lang = resolveLocale({
		cookieLocale: prefs.locale,
		uiLocales: query.get("ui_locales"),
		acceptLanguage: request.headers.get("accept-language"),
	});
	const t = messages[lang];
	const theme =
		prefs.theme === "system"
			? "light dark"
			: prefs.theme === "dark"
				? "dark"
				: "light";
	const nonce = crypto.randomUUID().replaceAll("-", "");
	const headers = new Headers(response.headers);
	headers.set(
		"content-security-policy",
		`${policy}; style-src 'nonce-${nonce}'`,
	);
	headers.set("referrer-policy", "no-referrer");
	headers.delete("content-length");
	headers.delete("etag");
	return new Response(
		`<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${t.title}</title>
<style nonce="${nonce}">
:root{color-scheme:${theme};font:100%/1.6 system-ui,sans-serif;--line:light-dark(#dedfe2,#36373c)}
*{box-sizing:border-box}
body{margin:0;min-height:100svh;display:grid;place-items:center;background:light-dark(#f7f8fa,#101113);color:light-dark(#17181b,#f6f7f8)}
main{margin:1rem;max-width:27rem;padding:clamp(1.25rem,5vw,2rem);border:1px solid var(--line);border-radius:1.25rem;background:light-dark(white,#1b1c20)}
strong{font-size:.9rem;letter-spacing:-.02em}
h1{font-size:1.5rem;line-height:1.25;letter-spacing:-.035em;margin:1.25rem 0 .65rem}
p{margin:0 0 1.5rem;color:light-dark(#50545d,#c2c6ce)}
button,a{display:block;width:100%;padding:.75rem;cursor:pointer;border-radius:.7rem;font:inherit;text-align:center}
button{font-weight:600;color:Canvas;background:CanvasText;border:0}
a{margin-top:.4rem;color:inherit;font-size:.9rem;text-underline-offset:.22em}
</style></head><body><main><strong>CinaSeek</strong><h1>${t.title}</h1><p>${t.detail}</p>
<form method="post" data-oidc-logout-confirmation action="${action}"><button type="submit" name="action" value="confirm">${t.confirm}</button></form>
<a href="${target}">${t.cancel}</a></main></body></html>`,
		{ headers },
	);
}
