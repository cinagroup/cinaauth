"use client";

import { usePathname } from "next/navigation";
import { useI18n } from "@/lib/i18n/i18n-context";
import type en from "@/lib/i18n/locales/en.json";
import { ME_SECTIONS } from "@/lib/me";

const pageKeys = new Map<string, keyof typeof en>([
	["/login", "login.signIn"],
	["/403", "error.403.title"],
	["/dashboard", "dashboard.title"],
	["/me", "me.title"],
	["/users", "users.title"],
	["/users/new", "users.create"],
	["/organizations", "organizations.title"],
	["/sessions", "sessions.title"],
	["/api-keys", "apiKeys.title"],
	["/api-docs", "apiDocs.title"],
	["/audit", "audit.title"],
	["/devices", "devices.title"],
	["/billing", "billing.title"],
	["/settings/agent-auth", "agentAuth.title"],
	["/settings/authentication", "authentication.title"],
	["/settings/delivery", "delivery.title"],
	["/settings/privacy-erasure", "erasure.title"],
	["/settings/scim", "scim.title"],
	["/settings/security", "security.title"],
	["/settings/social-providers", "social.title"],
	["/settings/sso", "sso.title"],
]);

// Only allow fixed labels in browser history. A detail heading may contain
// an email, and even a path segment can contain personal data.
function pageKey(pathname: string) {
	const key = pageKeys.get(pathname);
	if (key) return key;
	if (/^\/users\/[^/]+$/.test(pathname)) return "users.detailTitle";
	if (/^\/organizations\/[^/]+$/.test(pathname))
		return "organizations.detailTitle";
	return undefined;
}

/** Keep the browser tab in sync across App Router transitions and language changes. */
export function DocumentTitle() {
	const pathname = usePathname().replace(/\/$/, "");
	const { t } = useI18n();
	const section = ME_SECTIONS.find((item) => item.href === pathname);
	const key = pageKey(pathname);
	const label = section
		? `${t(`me.${section.key}.title`)} · ${t("me.title")}`
		: key && t(key);
	if (!label) return null;
	return <title>{`${label} | ${t("app.name")}`}</title>;
}
