import { cookies } from "next/headers";
import { createAuthProxyResponse, forwardAuthRequest } from "@/lib/auth";
import { resolveAuthRuntimeConfiguration } from "@/lib/auth-runtime-config";
import { LOCALE_COOKIE_NAME } from "@/lib/i18n";
import { shopLogoutPage } from "@/lib/shop-logout";

const proxyRequest = async (request: Request) => {
	const response = await forwardAuthRequest(request);
	const proxied = createAuthProxyResponse(response);
	if (
		request.method !== "GET" ||
		new URL(request.url).pathname !== "/api/auth/oauth2/end-session"
	)
		return proxied;
	const prefs = await cookies();
	return shopLogoutPage(request, proxied, {
		issuer: resolveAuthRuntimeConfiguration().baseURL,
		locale: prefs.get(LOCALE_COOKIE_NAME)?.value,
		theme: prefs.get("cinaseek-accounts-theme")?.value,
	});
};

export const GET = proxyRequest;
export const HEAD = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;
export const PATCH = proxyRequest;
export const DELETE = proxyRequest;
export const OPTIONS = proxyRequest;
