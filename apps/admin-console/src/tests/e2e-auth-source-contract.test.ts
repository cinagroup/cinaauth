import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const legacyScriptPaths = [
	"e2e/test.cjs",
	"e2e/test-full.cjs",
	"e2e/test-features.cjs",
] as const;

const require = createRequire(import.meta.url);
const authenticatedContext = require("../../e2e/authenticated-context.cjs") as {
	resolveStorageStatePath: (environment?: Record<string, string>) => string;
};

describe("Admin E2E authentication source contract", () => {
	it.each(legacyScriptPaths)(
		"%s never embeds credentials or calls the deleted password sign-in proxy",
		(scriptPath) => {
			const source = readFileSync(scriptPath, "utf8");

			expect(source).not.toContain("/api/auth/sign-in");
			expect(source).not.toMatch(/\b(?:EMAIL|PASSWORD)\s*=/);
			expect(source).not.toMatch(
				/["'`][A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}["'`]/i,
			);
			expect(source).not.toMatch(/\bpassword\s*:/i);
			expect(source).toContain("storageState");
			expect(source).toContain("createAuthenticatedContext");
		},
	);

	it("requires an existing external storageState file before launching a context", () => {
		expect(() => authenticatedContext.resolveStorageStatePath({})).toThrow(
			"CINASEEK_ADMIN_E2E_STORAGE_STATE is required",
		);
		expect(() =>
			authenticatedContext.resolveStorageStatePath({
				CINASEEK_ADMIN_E2E_STORAGE_STATE: join(
					tmpdir(),
					"missing-cinaseek-admin-storage-state.json",
				),
			}),
		).toThrow("must point to an existing storageState file");
	});

	it("uses external state and blocks service workers in Playwright", () => {
		const helperSource = readFileSync("e2e/authenticated-context.cjs", "utf8");

		expect(helperSource).toContain(
			'const STORAGE_STATE_ENV = "CINASEEK_ADMIN_E2E_STORAGE_STATE"',
		);
		expect(helperSource).toContain("existsSync(storageState)");
		expect(helperSource).toContain('serviceWorkers: "block"');
	});
});

const guard = require("../../e2e/authenticated-context.cjs") as {
	resolveAdminOrigin: (env: Record<string, string>) => string;
	assertTestSession: (
		session: Record<string, unknown>,
		env: Record<string, string>,
	) => void;
};

const local = { CINASEEK_ADMIN_E2E_BASE_URL: "http://localhost:42326" };
const writes = {
	...local,
	CINASEEK_ADMIN_E2E_ALLOW_WRITES: "1",
	CINASEEK_ADMIN_E2E_ADMIN_ID: "tester",
	CINASEEK_ADMIN_E2E_ORG_ID: "sandbox",
};
const actor = {
	userId: "tester",
	role: "super_admin",
	activeOrganizationId: "sandbox",
	impersonatedBy: null,
};

/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/e2e/README.md */
describe("Admin E2E isolation", () => {
	it.each(legacyScriptPaths)(
		"%s never defaults to public admin or accepts invalid TLS",
		(file) => {
			const source = readFileSync(file, "utf8");
			expect(source).not.toContain("admin.auth.cinaseek.si");
			expect(source).not.toContain("ignoreHTTPSErrors");
			expect(source).toContain("resolveAdminOrigin(");
		},
	);
	it.each([
		"",
		"https://admin.auth.cinaseek.si",
		"https://localhost.example.org",
		"https://localhost@external.invalid",
		"http://127.0.0.1:42326/path",
		"ftp://localhost",
		"http://localhost/?q=1",
		"http://alias@localhost",
	])("rejects an unsafe or missing origin %s", (value) => {
		expect(() =>
			guard.resolveAdminOrigin({ CINASEEK_ADMIN_E2E_BASE_URL: value }),
		).toThrow(/CINASEEK_ADMIN_E2E_BASE_URL/);
	});
	it("uses the configured loopback origin", () => {
		expect(guard.resolveAdminOrigin(local)).toBe(
			local.CINASEEK_ADMIN_E2E_BASE_URL,
		);
	});
	it.each([
		[actor, local],
		[actor, { ...writes, CINASEEK_ADMIN_E2E_ALLOW_WRITES: "0" }],
		[{ ...actor, activeOrganizationId: "other" }, writes],
		[{ ...actor, userId: "another" }, writes],
		[{ ...actor, impersonatedBy: "other" }, writes],
		[{ ...actor, role: "user" }, writes],
		[
			{ ...actor, activeOrganizationId: null },
			{ ...writes, CINASEEK_ADMIN_E2E_ORG_ID: "" },
		],
	])("blocks unscoped writes %#", (session, env) => {
		expect(() => guard.assertTestSession(session, env)).toThrow(/E2E/);
	});
	it("allows an explicitly selected test admin in the test tenant", () => {
		expect(() => guard.assertTestSession(actor, writes)).not.toThrow();
	});
});

type Fixture = {
	toggleKey: (id: string, enabled: boolean) => Promise<void>;
	resetFactor: () => Promise<void>;
	createOrganization: () => Promise<string>;
	createKey: () => Promise<string>;
};
const { withTestResources } = require("../../e2e/test-resources.cjs") as {
	withTestResources: (
		context: unknown,
		check: (fixture: Fixture) => Promise<void>,
		env: Record<string, string>,
	) => Promise<void>;
};

function fakeContext(sessions: Record<string, unknown>[], invalid = false) {
	const sent: string[] = [];
	const response = (data: unknown) => ({
		status: () => 200,
		json: async () => ({ ok: true, data }),
	});
	return {
		sent,
		request: {
			get: async (url: string, options: unknown) => {
				expect(url).toBe(
					local.CINASEEK_ADMIN_E2E_BASE_URL + "/api/admin/session",
				);
				expect(options).toMatchObject({ maxRedirects: 0 });
				return response(sessions.length > 1 ? sessions.shift() : sessions[0]);
			},
			fetch: async (
				url: string,
				{
					method,
					data,
					maxRedirects,
				}: {
					method: string;
					data: Record<string, unknown>;
					maxRedirects: number;
				},
			) => {
				expect(maxRedirects).toBe(0);
				const path = new URL(url).pathname;
				sent.push(method + " " + path);
				if (path.endsWith("/users/create"))
					return response({
						user: {
							...data,
							id: "newuser",
							...(invalid ? { email: "unrelated@example.org" } : {}),
						},
					});
				if (path.endsWith("/organizations"))
					return response({ ...data, id: "neworg" });
				if (path.endsWith("/api-keys"))
					return response({ ...data, id: "newkey", key: "single-use" });
				return response({ status: true });
			},
		},
	};
}

/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/e2e/README.md */
describe("local write fixture", () => {
	it("refuses missing opt-in, public domains and a different tenant before creation", async () => {
		for (const [session, env] of [
			[actor, local],
			[
				actor,
				{
					...writes,
					CINASEEK_ADMIN_E2E_BASE_URL: "https://admin.auth.cinaseek.si",
				},
			],
			[{ ...actor, activeOrganizationId: "other" }, writes],
		] as const) {
			const context = fakeContext([session]);
			await expect(
				withTestResources(context, async () => {}, env),
			).rejects.toThrow(/E2E/);
			expect(context.sent).toEqual([]);
		}
	});
	it("does not adopt an unrelated account from a mismatched create response", async () => {
		const context = fakeContext([actor], true);
		await expect(
			withTestResources(
				context,
				async (fixture) => fixture.resetFactor(),
				writes,
			),
		).rejects.toThrow("did not match");
		expect(context.sent).toEqual(["POST /api/admin/users/create"]);
	});
	it("rechecks the organization before every write, including cleanup", async () => {
		const context = fakeContext([
			actor,
			actor,
			{ ...actor, activeOrganizationId: "other" },
		]);
		await expect(
			withTestResources(
				context,
				async (fixture) => fixture.resetFactor(),
				writes,
			),
		).rejects.toThrow("cleanup incomplete");
		expect(context.sent).toEqual(["POST /api/admin/users/create"]);
	});
	it("rejects foreign IDs and cleans up only owned resources after an interrupted check", async () => {
		const context = fakeContext([actor]);
		await expect(
			withTestResources(
				context,
				async (fixture) => {
					await fixture.createOrganization();
					await fixture.createKey();
					await fixture.toggleKey("preexisting", false);
				},
				writes,
			),
		).rejects.toThrow("does not belong");
		expect(context.sent).toEqual([
			"POST /api/admin/users/create",
			"POST /api/admin/organizations",
			"POST /api/admin/api-keys",
			"DELETE /api/admin/api-keys/newkey",
			"POST /api/admin/organizations/neworg/delete",
			"DELETE /api/admin/users/newuser",
		]);
	});
});
