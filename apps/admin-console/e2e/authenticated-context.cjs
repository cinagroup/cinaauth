const { existsSync, statSync } = require("node:fs");
const { resolve } = require("node:path");

const STORAGE_STATE_ENV = "CINASEEK_ADMIN_E2E_STORAGE_STATE";

function resolveStorageStatePath(environment = process.env) {
	const configuredPath = environment[STORAGE_STATE_ENV]?.trim();
	if (!configuredPath) {
		throw new Error(
			`${STORAGE_STATE_ENV} is required. Capture a short-lived OIDC-authenticated Playwright storageState file first; see e2e/README.md.`,
		);
	}

	const storageState = resolve(configuredPath);
	if (!existsSync(storageState) || !statSync(storageState).isFile()) {
		throw new Error(
			`${STORAGE_STATE_ENV} must point to an existing storageState file.`,
		);
	}

	return storageState;
}

/** Accept only an explicit loopback origin. Never guess a deployment URL. */
function resolveAdminOrigin(environment = process.env) {
	const value = environment.CINASEEK_ADMIN_E2E_BASE_URL?.trim();
	if (
		value &&
		/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?\/?$/.test(
			value,
		) &&
		URL.canParse(value)
	) {
		return new URL(value).origin;
	}
	throw new Error(
		"CINASEEK_ADMIN_E2E_BASE_URL must be an explicit loopback origin.",
	);
}

/** Check the authoritative session again before each test mutation. */
function assertTestSession(session, environment = process.env) {
	const admin = environment.CINASEEK_ADMIN_E2E_ADMIN_ID?.trim();
	const tenant = environment.CINASEEK_ADMIN_E2E_ORG_ID?.trim();
	if (
		environment.CINASEEK_ADMIN_E2E_ALLOW_WRITES !== "1" ||
		!admin ||
		!tenant ||
		session?.role !== "super_admin" ||
		session.impersonatedBy ||
		session.userId !== admin ||
		session.activeOrganizationId !== tenant
	) {
		throw new Error(
			"E2E write refused. Check the test admin, active test organization and explicit write opt-in.",
		);
	}
}

/** Browser traffic defaults to read-only. Writes go through the scoped fixture. */
async function createAuthenticatedContext(browser, options = {}) {
	const origin = resolveAdminOrigin();
	const storageState = resolveStorageStatePath();
	const context = await browser.newContext({
		...options,
		storageState,
		serviceWorkers: "block",
	});
	await context.route("**/*", (route) => {
		const request = route.request();
		if (
			new URL(request.url()).origin !== origin ||
			!["GET", "HEAD"].includes(request.method())
		) {
			// cspell:ignore blockedbyclient
			return route.abort("blockedbyclient");
		}
		return route.continue();
	});
	return context;
}

function assertAuthenticatedAdminPage(page, baseUrl) {
	const expectedOrigin = new URL(baseUrl).origin;
	const currentUrl = new URL(page.url());
	const isAdminPage =
		currentUrl.origin === expectedOrigin &&
		currentUrl.pathname !== "/403" &&
		!currentUrl.pathname.startsWith("/login") &&
		!currentUrl.pathname.startsWith("/api/auth/oidc/");

	if (!isAdminPage) {
		throw new Error(
			"OIDC storageState is missing, expired, or not authorized for CinaSeek Admin. Capture a fresh short-lived state file.",
		);
	}

	return true;
}

module.exports = {
	resolveAdminOrigin,
	assertTestSession,
	STORAGE_STATE_ENV,
	assertAuthenticatedAdminPage,
	createAuthenticatedContext,
	resolveStorageStatePath,
};
