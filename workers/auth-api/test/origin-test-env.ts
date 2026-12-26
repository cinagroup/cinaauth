import { OIDC_DEMO_CLIENT_ID } from "@cinaauth/auth-web-contract";
import type { CloudflareBindings } from "../src/env";

export const PRODUCTION_ORIGIN_ENV = {
	CINAAUTH_URL: "https://auth.cinaseek.si",
	CINAAUTH_ACCOUNT_ORIGIN: "https://accounts.auth.cinaseek.si",
	CINAAUTH_ADMIN_ORIGIN: "https://admin.auth.cinaseek.si",
	CINAAUTH_CINATOKEN_ORIGIN: "https://token.cinaseek.si",
	CINAAUTH_CINATOKEN_CLIENT_ID: "cinatoken-admin",
	CINAAUTH_PASSKEY_RP_ID: "cinaseek.si",
	CINAAUTH_OIDC_DEMO_ENVIRONMENT: "production",
	CINAAUTH_OIDC_DEMO_ORIGIN: "https://oidc-demo.auth.cinaseek.si",
	CINAAUTH_OIDC_DEMO_CLIENT_ID: OIDC_DEMO_CLIENT_ID,
} as const;

export const makeOriginEnv = (
	overrides: Partial<CloudflareBindings> = {},
): CloudflareBindings =>
	({
		...PRODUCTION_ORIGIN_ENV,
		...overrides,
	}) as CloudflareBindings;
