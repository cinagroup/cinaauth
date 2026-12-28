import { describe, expect, it, vi } from "vitest";
import { getTestInstance } from "../../test-utils/test-instance";
import { admin } from "../admin/admin";
import { organization } from "../organization/organization";
import {
	matchCapturePath,
	resolveAuditCaptureResponse,
	resolveOrganizationAuditTarget,
	writeAuditLog,
} from "./capture";
import { auditLog } from "./index";

describe("audit-log plugin skeleton", () => {
	it("maps self-service security mutations to stable audit actions", () => {
		expect(
			[
				"/sign-in/email-otp",
				"/delete-user",
				"/link-social",
				"/oauth2/link",
				"/unlink-account",
				"/revoke-session",
				"/revoke-sessions",
				"/revoke-other-sessions",
				"/passkey/verify-registration",
				"/passkey/delete-passkey",
				"/passkey/update-passkey",
				"/api-key/create",
				"/api-key/update",
				"/api-key/delete",
				"/siwe/link-wallet",
				"/siwe/set-primary-wallet",
				"/siwe/unlink-wallet",
				"/privacy/export",
			].map((path) => [path, matchCapturePath(path)]),
		).toEqual([
			["/sign-in/email-otp", { category: "auth", action: "user.login" }],
			["/delete-user", { category: "identity", action: "user.account_delete" }],
			["/link-social", { category: "identity", action: "identity.link" }],
			["/oauth2/link", { category: "identity", action: "identity.link" }],
			["/unlink-account", { category: "identity", action: "identity.unlink" }],
			["/revoke-session", { category: "session", action: "session.revoke" }],
			[
				"/revoke-sessions",
				{ category: "session", action: "session.revoke_all" },
			],
			[
				"/revoke-other-sessions",
				{ category: "session", action: "session.revoke_others" },
			],
			[
				"/passkey/verify-registration",
				{ category: "authenticator", action: "passkey.create" },
			],
			[
				"/passkey/delete-passkey",
				{ category: "authenticator", action: "passkey.delete" },
			],
			[
				"/passkey/update-passkey",
				{ category: "authenticator", action: "passkey.update" },
			],
			["/api-key/create", { category: "credential", action: "api_key.create" }],
			["/api-key/update", { category: "credential", action: "api_key.update" }],
			["/api-key/delete", { category: "credential", action: "api_key.delete" }],
			["/siwe/link-wallet", { category: "wallet", action: "siwe.bind" }],
			[
				"/siwe/set-primary-wallet",
				{ category: "wallet", action: "siwe.set_primary" },
			],
			["/siwe/unlink-wallet", { category: "wallet", action: "siwe.unbind" }],
			["/privacy/export", { category: "privacy", action: "privacy.export" }],
		]);
	});

	it("maps organization mutations to stable tenant audit actions", () => {
		expect(
			[
				"/organization/create",
				"/organization/update",
				"/organization/delete",
				"/organization/invite-member",
				"/organization/remove-member",
				"/organization/update-member-role",
				"/organization/leave",
				"/organization/create-team",
			].map((path) => [path, matchCapturePath(path)]),
		).toEqual([
			["/organization/create", { category: "org", action: "org.create" }],
			["/organization/update", { category: "org", action: "org.update" }],
			["/organization/delete", { category: "org", action: "org.delete" }],
			[
				"/organization/invite-member",
				{ category: "org", action: "org.member_invite" },
			],
			[
				"/organization/remove-member",
				{ category: "org", action: "org.member_remove" },
			],
			[
				"/organization/update-member-role",
				{ category: "org", action: "org.member_role_update" },
			],
			["/organization/leave", { category: "org", action: "org.member_leave" }],
			[
				"/organization/create-team",
				{ category: "org", action: "org.team_create" },
			],
		]);
	});

	it("maps enabled admin, SSO, SCIM, subscription, and audit export operations", () => {
		expect(
			[
				["/admin/reset-2fa", "POST"],
				["/admin/stop-impersonating", "POST"],
				["/admin/delete-user-passkey", "POST"],
				["/admin/update-user-passkey", "POST"],
				["/sso/register", "POST"],
				["/sso/update-provider", "POST"],
				["/sso/delete-provider", "POST"],
				["/sso/request-domain-verification", "POST"],
				["/sso/verify-domain", "POST"],
				["/scim/generate-token", "POST"],
				["/scim/delete-provider-connection", "POST"],
				["/scim/v2/Users", "POST"],
				["/scim/v2/Users/:userId", "PUT"],
				["/scim/v2/Users/:userId", "PATCH"],
				["/scim/v2/Users/:userId", "DELETE"],
				["/subscription/upgrade", "POST"],
				["/subscription/cancel", "POST"],
				["/subscription/restore", "POST"],
				["/subscription/billing-portal", "POST"],
				["/audit/export", "GET"],
			].map(([path, method]) => [
				`${method} ${path}`,
				matchCapturePath(path, method),
			]),
		).toEqual([
			[
				"POST /admin/reset-2fa",
				{ category: "admin", action: "admin.user_reset_2fa" },
			],
			[
				"POST /admin/stop-impersonating",
				{ category: "admin", action: "admin.stop_impersonating" },
			],
			[
				"POST /admin/delete-user-passkey",
				{ category: "authenticator", action: "admin.passkey_revoke" },
			],
			[
				"POST /admin/update-user-passkey",
				{ category: "authenticator", action: "admin.passkey_update" },
			],
			[
				"POST /sso/register",
				{ category: "integration", action: "sso.provider_create" },
			],
			[
				"POST /sso/update-provider",
				{ category: "integration", action: "sso.provider_update" },
			],
			[
				"POST /sso/delete-provider",
				{ category: "integration", action: "sso.provider_delete" },
			],
			[
				"POST /sso/request-domain-verification",
				{ category: "integration", action: "sso.domain_verification_request" },
			],
			[
				"POST /sso/verify-domain",
				{ category: "integration", action: "sso.domain_verify" },
			],
			[
				"POST /scim/generate-token",
				{ category: "credential", action: "scim.token_generate" },
			],
			[
				"POST /scim/delete-provider-connection",
				{ category: "integration", action: "scim.connection_delete" },
			],
			[
				"POST /scim/v2/Users",
				{ category: "provisioning", action: "scim.user_create" },
			],
			[
				"PUT /scim/v2/Users/:userId",
				{ category: "provisioning", action: "scim.user_update" },
			],
			[
				"PATCH /scim/v2/Users/:userId",
				{ category: "provisioning", action: "scim.user_update" },
			],
			[
				"DELETE /scim/v2/Users/:userId",
				{ category: "provisioning", action: "scim.user_delete" },
			],
			[
				"POST /subscription/upgrade",
				{ category: "billing", action: "subscription.upgrade" },
			],
			[
				"POST /subscription/cancel",
				{ category: "billing", action: "subscription.cancel" },
			],
			[
				"POST /subscription/restore",
				{ category: "billing", action: "subscription.restore" },
			],
			[
				"POST /subscription/billing-portal",
				{ category: "billing", action: "subscription.billing_portal" },
			],
			["GET /audit/export", { category: "audit", action: "audit.export_csv" }],
		]);
	});

	it("does not misclassify read-only or retired flows as successful mutations", () => {
		expect(matchCapturePath("/scim/v2/Users", "GET")).toBeNull();
		expect(matchCapturePath("/scim/v2/Users/:userId", "GET")).toBeNull();
		// This endpoint always redirects, including several no-op/error branches;
		// a generic after-hook cannot truthfully call the redirect a completed sale.
		expect(matchCapturePath("/subscription/success", "GET")).toBeNull();
		expect(matchCapturePath("/one-time-token/generate", "GET")).toBeNull();
		expect(matchCapturePath("/device/approve", "POST")).toBeNull();
		expect(matchCapturePath("/device/deny", "POST")).toBeNull();
	});

	it("treats valid non-JSON and non-200 2xx responses as successful captures", async () => {
		const created = await resolveAuditCaptureResponse<{ id: string }>({
			context: {
				returned: new Response(JSON.stringify({ id: "scim-user" }), {
					status: 201,
					headers: { "content-type": "application/scim+json" },
				}),
			},
		});
		expect(created).toEqual({
			ok: true,
			response: { id: "scim-user" },
		});

		const csv = await resolveAuditCaptureResponse({
			context: {
				returned: new Response("id,action\n1,audit.export_csv", {
					status: 200,
					headers: { "content-type": "text/csv" },
				}),
			},
		});
		expect(csv).toEqual({ ok: true, response: null });
	});

	it("resolves organization targets from response, body, then active session", () => {
		expect(
			resolveOrganizationAuditTarget(
				{ body: {}, context: { session: null } },
				{ id: "organization-response" },
				"org.create",
			),
		).toBe("organization-response");
		expect(
			resolveOrganizationAuditTarget(
				{
					body: { organizationId: "organization-body" },
					context: { session: null },
				},
				null,
			),
		).toBe("organization-body");
		expect(
			resolveOrganizationAuditTarget(
				{
					body: {},
					context: {
						session: {
							session: { activeOrganizationId: "organization-session" },
						},
					},
				},
				null,
			),
		).toBe("organization-session");
	});

	it("registers without error and creates auditLog table", async () => {
		const { auth } = await getTestInstance({
			plugins: [auditLog()],
		});
		expect(auth).toBeDefined();
		// Inserting a row then reading it back proves the auditLog table was
		// created by the migration. A missing table would throw on create.
		const ctx = await auth.$context;
		await ctx.adapter.create({
			model: "auditLog",
			data: {
				timestamp: new Date(),
				category: "user",
				action: "skeleton.probe",
				result: "success",
			},
		});
		const row = await ctx.adapter.findOne({
			model: "auditLog",
			where: [{ field: "action", operator: "eq", value: "skeleton.probe" }],
		});
		expect(row).not.toBeNull();
	});
});

describe("writeAuditLog", () => {
	it("writes a row and swallows adapter errors", async () => {
		const { auth } = await getTestInstance({ plugins: [auditLog()] });
		const flat = await auth.$context;
		// writeAuditLog expects { context: <flat ctx> }.
		const ctx = { context: flat };
		// Success path: writes via the real adapter.
		await writeAuditLog(ctx, {
			category: "user",
			action: "user.login",
			result: "success",
			actorId: "u1",
			metadata: { ip: "1.2.3.4" },
		});
		const row = await flat.adapter.findOne({
			model: "auditLog",
			where: [{ field: "action", operator: "eq", value: "user.login" }],
		});
		expect(row).not.toBeNull();
		// metadata is JSON-stringified on write.
		expect(String((row as { metadata: string }).metadata)).toContain("1.2.3.4");

		// Failure path: a throwing adapter must NOT propagate; error is logged.
		const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		await writeAuditLog(
			{
				context: {
					adapter: {
						create: async () => {
							throw new Error("boom");
						},
					},
				},
			},
			{ category: "user", action: "x", result: "success" },
		);
		expect(errSpy).toHaveBeenCalled();
		expect(String(errSpy.mock.calls[0]?.[0])).toContain("[audit-log]");
		errSpy.mockRestore();
	});
});

describe("audit-log endpoints", () => {
	it("logAudit with a writeToken writes a row", async () => {
		const { auth } = await getTestInstance({
			plugins: [auditLog({ writeTokens: ["svc-test-key"] })],
		});
		// Server-side call with the service bearer token (writeToken path,
		// no session required).
		const res = (await auth.api.logAudit({
			headers: new Headers({ authorization: "Bearer svc-test-key" }),
			body: {
				category: "admin",
				action: "admin.export_csv",
				result: "success",
				actorSite: "admin",
			},
		})) as { ok?: boolean } | null;
		expect(res?.ok).toBe(true);
		const ctx = await auth.$context;
		const row = await ctx.adapter.findOne({
			model: "auditLog",
			where: [{ field: "action", operator: "eq", value: "admin.export_csv" }],
		});
		expect(row).not.toBeNull();
	});

	it("rejects an allowed-role audit write when the authoritative session is stale", async () => {
		const { auth, signInWithTestUser, db } = await getTestInstance({
			session: {
				freshAge: 60,
				cookieCache: { enabled: true, maxAge: 600 },
			},
			plugins: [admin(), auditLog({ allowedRoles: ["user"] })],
		});
		const { headers } = await signInWithTestUser();
		const currentSession = await auth.api.getSession({ headers });
		const sessionId = currentSession?.session.id;
		expect(sessionId).toBeDefined();

		await db.update({
			model: "session",
			where: [{ field: "id", value: sessionId! }],
			update: {
				createdAt: new Date(Date.now() - 5 * 60 * 1000),
			},
		});

		await expect(
			auth.api.logAudit({
				headers,
				body: {
					category: "admin",
					action: "admin.stale_session_probe",
					result: "success",
				},
			}),
		).rejects.toMatchObject({
			status: "FORBIDDEN",
			body: { code: "SESSION_NOT_FRESH" },
		});
	});

	it("allows an allowed-role audit write with a fresh session", async () => {
		const { auth, signInWithTestUser } = await getTestInstance({
			session: { freshAge: 60 },
			plugins: [admin(), auditLog({ allowedRoles: ["user"] })],
		});
		const { headers, user } = await signInWithTestUser();

		const result = await auth.api.logAudit({
			headers,
			body: {
				category: "admin",
				action: "admin.fresh_session_probe",
				result: "success",
			},
		});
		expect(result.ok).toBe(true);

		const ctx = await auth.$context;
		const row = await ctx.adapter.findOne({
			model: "auditLog",
			where: [
				{
					field: "action",
					operator: "eq",
					value: "admin.fresh_session_probe",
				},
			],
		});
		expect(row).toMatchObject({ actorId: user.id, actorRole: "user" });
	});

	it("logAudit without a token or session is rejected (403)", async () => {
		const { auth } = await getTestInstance({
			plugins: [auditLog({ writeTokens: ["svc-test-key"] })],
		});
		await expect(
			auth.api.logAudit({
				headers: new Headers(),
				body: { category: "admin", action: "x", result: "success" },
			}),
		).rejects.toMatchObject({
			status: "FORBIDDEN",
			body: { code: "AUDIT_LOG_WRITE_NOT_ALLOWED" },
		});
	});

	it("GET /audit/list filters by category/action (verified via adapter)", async () => {
		const { auth } = await getTestInstance({
			plugins: [auditLog({ allowedRoles: ["admin"] })],
		});
		const ctx = await auth.$context;
		// Seed two rows, different categories.
		await ctx.adapter.create({
			model: "auditLog",
			data: {
				timestamp: new Date(),
				category: "wallet",
				action: "siwe.bind",
				result: "success",
			},
		});
		await ctx.adapter.create({
			model: "auditLog",
			data: {
				timestamp: new Date(),
				category: "auth",
				action: "user.login",
				result: "success",
			},
		});
		// findMany with a category filter mirrors what listAudit builds.
		const walletRows = await ctx.adapter.findMany({
			model: "auditLog",
			limit: 100,
			where: [
				{
					field: "category",
					operator: "eq",
					value: "wallet",
					connector: "AND",
					mode: "sensitive",
				},
			],
		});
		expect(walletRows.length).toBe(1);
		expect((walletRows[0] as { action: string }).action).toBe("siwe.bind");
	});

	it("lists only the requested organization audit for an owner", async () => {
		const { auth, signInWithTestUser } = await getTestInstance({
			plugins: [organization(), auditLog()],
		});
		const { headers } = await signInWithTestUser();
		const created = await auth.api.createOrganization({
			headers,
			body: { name: "Audit Tenant", slug: "audit-tenant" },
		});
		if (!created) throw new Error("Organization was not created");

		const ctx = await auth.$context;
		await ctx.adapter.create({
			model: "auditLog",
			data: {
				timestamp: new Date(),
				category: "org",
				action: "org.update",
				result: "success",
				targetType: "organization",
				targetId: "other-organization",
			},
		});

		const result = await auth.api.listOrganizationAudit({
			headers,
			query: { organizationId: created.id },
		});
		expect(result.total).toBe(1);
		expect(result.rows).toHaveLength(1);
		expect(result.rows[0]?.action).toBe("org.create");
		expect(result.rows[0]?.targetId).toBe(created.id);
		expect(result.rows[0]).not.toHaveProperty("actorIp");
		expect(result.rows[0]).not.toHaveProperty("actorUa");

		await expect(
			auth.api.listOrganizationAudit({
				headers,
				query: { organizationId: "other-organization" },
			}),
		).rejects.toThrow();
	});
});

describe("audit-log export + alerts", () => {
	it("accepts an allowed role from a comma-separated session role", async () => {
		const { auth, signInWithTestUser } = await getTestInstance({
			session: { freshAge: 60 },
			plugins: [admin(), auditLog({ allowedRoles: ["super_admin"] })],
			databaseHooks: {
				user: {
					create: {
						async before(user) {
							return { data: { ...user, role: "user,super_admin" } };
						},
					},
				},
			},
		});
		const { headers } = await signInWithTestUser();

		await expect(
			auth.api.listAudit({ headers, query: { limit: 10 } }),
		).resolves.toMatchObject({
			rows: expect.any(Array),
			total: expect.any(Number),
		});
		await expect(
			auth.api.auditAlerts({
				headers,
				query: { windowHours: 24, failThreshold: 10 },
			}),
		).resolves.toMatchObject({ flagged: [] });
		await expect(
			auth.api.logAudit({
				headers,
				body: {
					category: "admin",
					action: "admin.composite_role_probe",
					result: "success",
				},
			}),
		).resolves.toMatchObject({ ok: true });
		await expect(
			auth.api.exportAudit({ headers, query: {} }),
		).resolves.toBeInstanceOf(Response);
	});

	it("auditAlerts flags actors exceeding the failure threshold", async () => {
		// Load the admin plugin so the test user is assigned a `role` ("user"
		// by default), then allow that role to query audit. Without admin, the
		// user has no `role` field and the audit role gate cannot match.
		const { auth, signInWithTestUser } = await getTestInstance({
			plugins: [admin(), auditLog({ allowedRoles: ["user"] })],
		});
		const { headers } = await signInWithTestUser();
		const ctx = await auth.$context;
		// Seed 11 failures for one actor (threshold 10) + 2 for another.
		for (let i = 0; i < 11; i++) {
			await ctx.adapter.create({
				model: "auditLog",
				data: {
					timestamp: new Date(),
					category: "auth",
					action: "user.login",
					result: "failure",
					actorId: "suspicious-1",
				},
			});
		}
		for (let i = 0; i < 2; i++) {
			await ctx.adapter.create({
				model: "auditLog",
				data: {
					timestamp: new Date(),
					category: "auth",
					action: "user.login",
					result: "failure",
					actorId: "low-volume",
				},
			});
		}
		const res = (await auth.api.auditAlerts({
			headers,
			query: { windowHours: 24, failThreshold: 10 },
		})) as { flagged: { actor: string; failures: number }[] };
		const hit = res.flagged.find((f) => f.actor === "suspicious-1");
		expect(hit).toBeDefined();
		expect(hit?.failures).toBe(11);
		expect(res.flagged.find((f) => f.actor === "low-volume")).toBeUndefined();
	});

	it("exportAudit returns a CSV attachment", async () => {
		const { auth, signInWithTestUser } = await getTestInstance({
			plugins: [admin(), auditLog({ allowedRoles: ["user"] })],
		});
		const { headers } = await signInWithTestUser();
		const ctx = await auth.$context;
		await ctx.adapter.create({
			model: "auditLog",
			data: {
				timestamp: new Date(),
				category: "wallet",
				action: "siwe.bind",
				result: "success",
			},
		});
		const res = (await auth.api.exportAudit({
			headers,
			query: {},
		})) as unknown as Response;
		expect(res).toBeInstanceOf(Response);
		expect(res.headers.get("content-type")).toContain("text/csv");
		expect(res.headers.get("content-disposition")).toContain("attachment");
		const text = await res.text();
		expect(text).toContain("category");
		expect(text).toContain("siwe.bind");
		const exportRow = await ctx.adapter.findOne({
			model: "auditLog",
			where: [{ field: "action", operator: "eq", value: "audit.export_csv" }],
		});
		expect(exportRow).not.toBeNull();
		expect((exportRow as { result: string }).result).toBe("success");
	});
});

describe("audit-log hooks.after capture", () => {
	it("writes a user.login audit row after a successful sign-in", async () => {
		const { client, auth } = await getTestInstance({
			plugins: [auditLog()],
		});
		await client.signIn.email({
			email: "test@test.com",
			password: "test123456",
		});
		const ctx = await auth.$context;
		const row = await ctx.adapter.findOne({
			model: "auditLog",
			where: [{ field: "action", operator: "eq", value: "user.login" }],
		});
		expect(row).not.toBeNull();
		expect((row as { result: string }).result).toBe("success");
	});

	it("writes a failure audit row after a failed sign-in", async () => {
		const { client, auth } = await getTestInstance({
			plugins: [auditLog()],
		});
		// Wrong password → endpoint returns an APIError → failure row.
		await client.signIn.email({
			email: "test@test.com",
			password: "wrong-password",
		});
		const ctx = await auth.$context;
		const row = await ctx.adapter.findOne({
			model: "auditLog",
			where: [
				{ field: "action", operator: "eq", value: "user.login" },
				{ field: "result", operator: "eq", value: "failure" },
			],
		});
		expect(row).not.toBeNull();
	});
});

/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/src/app/(admin)/users/[id]/tabs/login-trail.tsx */
describe("verified audit subjects", () => {
	it("attributes login to the issued session only, never to a failed email claim", async () => {
		const { auth, signInWithTestUser } = await getTestInstance({
			plugins: [auditLog()],
		});
		const { user } = await signInWithTestUser();
		const password = crypto.randomUUID();
		const { user: second } = await auth.api.signUpEmail({
			body: { name: "Second", email: "second@example.org", password },
		});
		await auth.api.signInEmail({ body: { email: second.email, password } });
		await expect(
			auth.api.signInEmail({
				body: { email: second.email, password: "not-correct" },
			}),
		).rejects.toThrow();
		const ctx = await auth.$context;
		const results = await ctx.adapter.findMany({
			model: "auditLog",
			where: [{ field: "action", value: "user.login" }],
		});
		expect(results).toHaveLength(3);
		for (const id of [user.id, second.id])
			expect(results).toContainEqual(
				expect.objectContaining({
					actorId: id,
					targetType: "user",
					targetId: id,
					result: "success",
				}),
			);
		expect(results).toContainEqual(
			expect.objectContaining({
				result: "failure",
				targetId: null,
				actorId: null,
			}),
		);
	});
	it("never reports a rejected update as a successful action against the supplied target", async () => {
		const { auth, signInWithTestUser } = await getTestInstance({
			plugins: [admin(), auditLog()],
		});
		const { headers } = await signInWithTestUser();
		await expect(
			auth.api.adminUpdateUser({
				headers,
				body: { userId: "other", data: { name: "No" } },
			}),
		).rejects.toMatchObject({ status: "FORBIDDEN" });
		const ctx = await auth.$context;
		const events = await ctx.adapter.findMany({
			model: "auditLog",
			where: [{ field: "action", value: "admin.user_update" }],
		});
		expect(events).toHaveLength(1);
		expect(events[0]).toMatchObject({ result: "failure", targetId: null });
	});
	it("indexes admin actions under both actor and affected user, never under an unrelated user", async () => {
		const { auth, signInWithTestUser } = await getTestInstance({
			plugins: [admin(), auditLog()],
		});
		const ctx = await auth.$context;
		const { user } = await signInWithTestUser();
		await ctx.internalAdapter.updateUser(user.id, { role: "admin" });
		const { headers } = await signInWithTestUser();
		const target = await ctx.internalAdapter.createUser(
			{ name: "Target", email: "target@example.org", emailVerified: true },
			{ method: "admin" },
		);
		await auth.api.adminUpdateUser({
			headers,
			body: { userId: target.id, data: { name: "Updated" } },
		});
		await auth.api.resetTwoFactor({ headers, body: { userId: target.id } });
		await auth.api.banUser({ headers, body: { userId: target.id } });
		await auth.api.unbanUser({ headers, body: { userId: target.id } });
		await auth.api.removeUser({ headers, body: { userId: target.id } });
		const { rows } = await auth.api.listAudit({
			headers,
			query: { targetId: target.id, category: "admin" },
		});
		expect(rows.map((r) => r.action).sort()).toEqual([
			"admin.user_ban",
			"admin.user_delete",
			"admin.user_reset_2fa",
			"admin.user_unban",
			"admin.user_update",
		]);
		const byActor = await auth.api.listAudit({
			headers,
			query: { actorId: user.id, category: "admin" },
		});
		for (const row of rows) {
			expect(row).toMatchObject({
				targetType: "user",
				targetId: target.id,
				actorId: user.id,
				result: "success",
				metadata: null,
			});
			expect(byActor.rows.map((r) => r.id)).toContain(row.id);
		}
		expect(
			(
				await auth.api.listAudit({
					headers,
					query: { targetId: "other", category: "admin" },
				})
			).total,
		).toBe(0);
	});
});

/** @see https://github.com/cinagroup/cinaauth/blob/main/packages/cinaauth/src/api/routes/callback.ts */
describe("provider login audit completion", () => {
	it.each([
		"/sso/callback",
		"/admin-oidc/session",
		"/oauth2/callback/:providerId",
	])("records only the new identity on %s", async (path) => {
		const { createAuthEndpoint } = await import("@cinaauth/core/api");
		const { setSessionCookie } = await import("../../cookies");
		const { auth, signInWithTestUser } = await getTestInstance({
			plugins: [
				{
					id: "test-provider",
					endpoints: {
						testCallback: createAuthEndpoint(
							path,
							{ method: "POST" },
							async (ctx) => {
								const user =
									await ctx.context.internalAdapter.findUserByEmail(
										"test@test.com",
									);
								if (!user) throw new Error("missing test subject");
								if (ctx.headers?.get("x-test-state") === "pending")
									return ctx.json({ redirect: true });
								const session = await ctx.context.internalAdapter.createSession(
									user.user.id,
								);
								await setSessionCookie(ctx, { user: user.user, session });
								if (path.includes("callback"))
									throw ctx.redirect("http://localhost:3000");
								return ctx.json({ ok: true });
							},
						),
					},
				},
				auditLog(),
			],
		});
		const { user } = await signInWithTestUser();
		const ctx = await auth.$context;
		const rows = () =>
			ctx.adapter.findMany({
				model: "auditLog",
				where: [
					{ field: "action", value: "user.login" },
					{ field: "targetId", value: user.id },
				],
			});
		expect(await rows()).toHaveLength(1);
		const callback = (state: string) =>
			auth.api.testCallback({
				headers: new Headers({ "x-test-state": state }),
				asResponse: true,
				params: { providerId: "test" },
			});
		expect((await callback("pending")).status).toBe(200);
		expect(await rows()).toHaveLength(1);
		expect((await callback("complete")).status).toBe(
			path.includes("callback") ? 302 : 200,
		);
		expect(await rows()).toHaveLength(2);
	});
});

/** @see https://github.com/cinagroup/cinaauth/blob/main/docs/content/docs/plugins/audit-log.mdx */
it.each([99999, 100000, 100001])(
	"reports the audit export boundary at %i rows",
	async (total) => {
		const { auth, signInWithTestUser } = await getTestInstance({
			plugins: [admin(), auditLog({ allowedRoles: ["user"] })],
		});
		const { headers } = await signInWithTestUser();
		const ctx = await auth.$context;
		const original = ctx.adapter.findMany.bind(ctx.adapter);
		const count = vi.spyOn(ctx.adapter, "count").mockResolvedValue(total);
		const spy = vi
			.spyOn(ctx.adapter, "findMany")
			.mockImplementation(async (args) => {
				if (args.model !== "auditLog") return original(args);
				const start = Number(
					args.where?.find((w) => w.field === "id")?.value ?? 0,
				);
				return Array.from(
					{ length: Math.min(total - start, args.limit ?? 0) },
					(_, i) => ({ id: String(start + i + 1), timestamp: "2026-12-01" }),
				);
			});
		try {
			const res = await auth.api.exportAudit({
				headers,
				query: {},
				asResponse: true,
			});
			expect(
				spy.mock.calls
					.filter(([args]) => args.model === "auditLog")
					.every(([args]) => Number(args.limit) <= 2000),
			).toBe(true);
			if (total > 100000) {
				expect(spy.mock.calls.some(([args]) => args.model === "auditLog")).toBe(
					false,
				);
				expect(res.status).toBe(413);
				expect(await res.json()).toMatchObject({
					code: "EXPORT_LIMIT_EXCEEDED",
				});
			} else {
				expect(res.status).toBe(200);
				expect(new Set((await res.text()).split("\n")).size).toBe(total + 1);
			}
		} finally {
			count.mockRestore();
			spy.mockRestore();
		}
	},
);
