// @vitest-environment node

import { admin } from "cinaauth/plugins/admin";
import { auditLog } from "cinaauth/plugins/audit-log";
import { getTestInstance } from "cinaauth/test";
import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { GET as alerts } from "@/app/api/admin/audit/alerts/route";
import { GET as download } from "@/app/api/admin/export/route";
import { cinaauthConfig } from "@/lib/cinaauth/config";

const fetcher = vi.hoisted(() => vi.fn());
vi.mock("@/lib/cinaauth/fetcher", () => ({ fetchAuthRequest: fetcher }));
vi.mock("@/lib/cinaauth/session", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/cinaauth/session")>()),
	resolveAdminSession: async () => ({ userId: "actor", role: "super_admin" }),
}));
vi.mock("@/lib/recent-auth-guard", () => ({
	requireRecentAdminAuthentication: vi.fn(),
}));

/** @see https://github.com/cinagroup/cinaauth/blob/main/packages/cinaauth/src/plugins/audit-log/routes.ts */
it("keeps the actual alert boundary and filtered, audited CSV in sync with the Worker", async () => {
	const { auth, signInWithTestUser } = await getTestInstance({
		baseURL: cinaauthConfig.baseUrl,
		trustedOrigins: [cinaauthConfig.requestOrigin],
		advanced: { useSecureCookies: false },
		plugins: [admin(), auditLog({ allowedRoles: ["super_admin"] })],
	});
	const ctx = await auth.$context;
	const { user } = await signInWithTestUser();
	await ctx.internalAdapter.updateUser(user.id, { role: "super_admin" });
	const { headers } = await signInWithTestUser();
	fetcher.mockImplementation((req: Request) => auth.handler(req));
	const request = (path: string) =>
		new NextRequest(cinaauthConfig.requestOrigin + "/api/admin/" + path, {
			headers,
		});
	for (const n of [4, 5, 7, 8]) {
		for (let i = 0; i < n; i++) {
			await ctx.adapter.create({
				model: "auditLog",
				data: {
					action: "user.login",
					category: "auth",
					actorId: "actor-" + n,
					actorIp: "10.20.30.40",
					actorUa: 'one,"quote"\nnext',
					result: "failure",
					timestamp: new Date(Date.now() - (n === 8 ? 25 : 1) * 3600000),
				},
			});
		}
	}
	const response = await alerts(
		request("audit/alerts?windowHours=24&failThreshold=5"),
	);
	expect(response.status).toBe(200);
	const payload = (await response.json()) as { data: { flagged: unknown[] } };
	expect(payload.data.flagged).toHaveLength(2);
	expect(payload.data.flagged).toEqual(
		expect.arrayContaining([
			{ actor: "actor-5", failures: 5 },
			{ actor: "actor-7", failures: 7 },
		]),
	);
	const exported = await download(request("export?kind=audit&actorId=actor-5"));
	expect(exported.status).toBe(200);
	const csv = await exported.text();
	expect(csv.match(/10\.20\.x\.x/g)).toHaveLength(5);
	expect(csv).toContain('"one,""quote""\nnext"');
	expect(csv).not.toContain("10.20.30.40");
	expect(csv).not.toContain("actor-7");
	const rows = await ctx.adapter.findMany({
		model: "auditLog",
		where: [{ field: "action", value: "audit.export_csv" }],
	});
	expect(rows).toHaveLength(1);
	expect(rows[0]).toMatchObject({ result: "success" });
});
