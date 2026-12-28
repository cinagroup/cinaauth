import {
	ADMIN_OIDC_CLIENT_ID,
	ADMIN_OIDC_ORIGIN,
} from "@cinaauth/auth-web-contract";

import type { Locale } from "./i18n";

export interface OAuthConsentScope {
	scope: string;
	label: string;
	description?: string;
}

type OAuthConsentScopeMetadata = Omit<OAuthConsentScope, "scope">;

export type OAuthConsentSearchParams = Record<
	string,
	string | string[] | undefined
>;

const oauthConsentScopeMetadata = {
	openid: {
		label: "Verify your identity",
		description: "Access your unique CinaSeek account identifier.",
	},
	profile: {
		label: "Read your profile",
		description: "Read your name and profile picture.",
	},
	email: {
		label: "Read your email address",
		description: "Read your email address and whether it is verified.",
	},
	offline_access: {
		label: "Maintain access",
		description:
			"Access your authorized data when you are not actively using the application.",
	},
	"read:organization": {
		label: "Read your organization",
		description: "Read information about your active CinaSeek organization.",
	},
} satisfies Readonly<Record<string, OAuthConsentScopeMetadata>>;

const localizedScopeMetadata = {
	en: oauthConsentScopeMetadata,
	"zh-CN": {
		openid: {
			label: "验证身份",
			description: "获取你的 CinaSeek 账号唯一标识。",
		},
		profile: { label: "读取个人资料", description: "读取你的姓名和头像。" },
		email: {
			label: "读取邮箱地址",
			description: "读取你的邮箱地址及其验证状态。",
		},
		offline_access: {
			label: "保持访问权限",
			description: "即使你不在使用此应用，也能访问已授权的数据。",
		},
		"read:organization": {
			label: "读取组织信息",
			description: "读取你当前的 CinaSeek 组织信息。",
		},
	},
	"zh-TW": {
		openid: {
			label: "驗證身分",
			description: "取得你的 CinaSeek 帳號唯一識別碼。",
		},
		profile: { label: "讀取個人資料", description: "讀取你的姓名和大頭照。" },
		email: {
			label: "讀取電子郵件地址",
			description: "讀取你的電子郵件地址及其驗證狀態。",
		},
		offline_access: {
			label: "保留存取權",
			description: "即使你未使用此應用程式，仍可存取已授權的資料。",
		},
		"read:organization": {
			label: "讀取組織資訊",
			description: "讀取你目前的 CinaSeek 組織資訊。",
		},
	},
} satisfies Record<Locale, typeof oauthConsentScopeMetadata>;

function readOAuthConsentScopeMetadata(
	scope: string,
	locale: Locale,
): OAuthConsentScopeMetadata | undefined {
	if (!Object.hasOwn(oauthConsentScopeMetadata, scope)) {
		return undefined;
	}

	return localizedScopeMetadata[locale][
		scope as keyof typeof oauthConsentScopeMetadata
	];
}

/**
 * Resolves every requested OAuth scope into user-visible consent metadata.
 * Unknown scopes remain visible using their original token as the label.
 */
export function resolveOAuthConsentScopes(
	value: string | null | undefined,
	locale: Locale = "en",
): OAuthConsentScope[] {
	const scopes = Array.from(
		new Set((value ?? "").split(/\s+/).filter(Boolean)),
	);

	return scopes.map((scope) => {
		const metadata = readOAuthConsentScopeMetadata(scope, locale);

		return metadata ? { scope, ...metadata } : { scope, label: scope };
	});
}

/** Preserves the complete Worker-issued consent query across reauthentication. */
export function buildOAuthConsentSignInPath(
	searchParams: OAuthConsentSearchParams,
) {
	const params = new URLSearchParams();
	for (const [name, value] of Object.entries(searchParams)) {
		if (Array.isArray(value)) {
			for (const entry of value) params.append(name, entry);
		} else if (value !== undefined) {
			params.append(name, value);
		}
	}
	return `/sign-in?${params.toString()}`;
}

/** Produces a local, non-network client mark for the consent screen. */
export function getOAuthClientMonogram(clientName: string) {
	return Array.from(clientName.trim())[0]?.toLocaleUpperCase() ?? "A";
}

/** Identifies first-party clients whose ownership is defined by the shared Auth contract. */
export function isOfficialCinaSeekOAuthClient(clientId: string) {
	return clientId === ADMIN_OIDC_CLIENT_ID;
}

/** Returns a trusted return host for contract-defined first-party clients. */
export function getOfficialCinaSeekOAuthClientReturnHost(clientId: string) {
	if (clientId !== ADMIN_OIDC_CLIENT_ID) return undefined;
	return new URL(ADMIN_OIDC_ORIGIN).host;
}
