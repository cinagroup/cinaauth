import { describe, expect, it, vi } from "vitest";
import { getTestInstance } from "../../test-utils/test-instance";
import { auditLog } from "../audit-log";
import { admin } from "./admin";

/**
 * Build a test instance where the default test user is assigned the "admin"
 * role via a one-off database hook (mirrors admin.test.ts:90-93), so the
 * `stats:read` permission (granted to adminAc) is satisfied.
 */
async function statsInstance() {
	return getTestInstance(
		{
			plugins: [admin(), auditLog()],
			databaseHooks: {
				user: {
					create: {
						async before(user) {
							return { data: { ...user, role: "admin" } };
						},
					},
				},
			},
		},
		{ testUser: { name: "Admin" } },
	);
}

describe("admin stats endpoints", () => {
	it("overview counts every configured account provider", async () => {
		const { auth, signInWithTestUser } = await statsInstance();
		const { headers, user } = await signInWithTestUser();
		const context = await auth.$context;
		for (const [providerId, accountId] of [
			["google", "google-1"],
			["google", "google-2"],
			["github", "github-1"],
			["siwe", "wallet-1"],
			["acme-oidc", "acme-1"],
		] as const) {
			await context.internalAdapter.createAccount({
				userId: user.id,
				providerId,
				accountId,
			});
		}
		const res = (await auth.api.statsOverview({ headers })) as {
			totalUsers: number;
			loginChannels: Record<string, number>;
		};
		expect(res.totalUsers).toBeGreaterThanOrEqual(1);
		expect(res.loginChannels).toMatchObject({
			emailPassword: 1,
			google: 2,
			github: 1,
			siwe: 1,
			"acme-oidc": 1,
		});
	});

	it("signups returns a bucket per day in the range", async () => {
		const { auth, signInWithTestUser } = await statsInstance();
		const { headers } = await signInWithTestUser();
		const res = (await auth.api.statsSignups({
			headers,
			query: { range: "7d" },
		})) as { range: string; data: { date: string; count: number }[] };
		expect(res.range).toBe("7d");
		expect(res.data.length).toBe(7);
		const total = res.data.reduce((sum, d) => sum + d.count, 0);
		expect(total).toBeGreaterThanOrEqual(1);
	});

	it("security-today returns zeroes gracefully without seeded audit data", async () => {
		const { auth, signInWithTestUser } = await statsInstance();
		const { headers } = await signInWithTestUser();
		const res = (await auth.api.statsSecurityToday({ headers })) as {
			failedLoginsToday: number;
			otpRequestsToday: number;
			geoAnomalyCount: number;
		};
		expect(res.failedLoginsToday).toBeGreaterThanOrEqual(0);
		expect(res.otpRequestsToday).toBeGreaterThanOrEqual(0);
		expect(res.geoAnomalyCount).toBeGreaterThanOrEqual(0);
	});
});

/** @see https://github.com/cinagroup/cinaauth/blob/main/docs/content/docs/plugins/admin.mdx */
describe("dashboard consistency", () => {
	it("counts strictly live sessions and marks only this session", async () => {
		const { auth, signInWithTestUser } = await statsInstance();
		const { headers, user } = await signInWithTestUser();
		const ctx = await auth.$context;
		const current = await auth.api.getSession({ headers });
		for (const existing of await ctx.internalAdapter.listSessions(user.id)) {
			if (existing.id !== current!.session.id)
				await ctx.internalAdapter.deleteSession(existing.token);
		}
		vi.useFakeTimers({ toFake: ["Date"] });
		try {
			for (const ms of [-1000, 0, 1000]) {
				const row = await ctx.internalAdapter.createSession(user.id);
				await ctx.internalAdapter.updateSession(row.token, {
					expiresAt: new Date(Date.now() + ms),
				});
			}
			const list = await auth.api.listAllSessions({
				headers,
				query: { activeOnly: "true" },
			});
			expect(list.total).toBe(2);
			expect(
				list.sessions.filter((r) => "isCurrent" in r && r.isCurrent),
			).toHaveLength(1);
			expect((await auth.api.statsOverview({ headers })).activeSessions).toBe(
				2,
			);
			const other = list.sessions.find(
				(r) => !("isCurrent" in r && r.isCurrent),
			);
			await ctx.internalAdapter.deleteSession(
				(await ctx.adapter.findOne<{ token: string }>({
					model: "session",
					where: [{ field: "id", value: other!.id }],
				}))!.token,
			);
			expect((await auth.api.statsOverview({ headers })).activeSessions).toBe(
				1,
			);
		} finally {
			vi.useRealTimers();
		}
	});
	it("separates missing optional sources from a database failure", async () => {
		const { auth, signInWithTestUser } = await statsInstance();
		const { headers } = await signInWithTestUser();
		const ctx = await auth.$context;
		expect(await auth.api.statsOverview({ headers })).toMatchObject({
			organizationCount: 0,
			unavailableSources: ["organization", "two-factor"],
		});
		const original = ctx.adapter.count.bind(ctx.adapter);
		const spy = vi
			.spyOn(ctx.adapter, "count")
			.mockImplementation((args) =>
				args.model === "session"
					? Promise.reject(new Error("timeout"))
					: original(args),
			);
		try {
			await expect(auth.api.statsOverview({ headers })).rejects.toThrow(
				"timeout",
			);
		} finally {
			spy.mockRestore();
		}
	});
	it("reads beyond the old 100000 account cap with bounded pages", async () => {
		const { auth, signInWithTestUser } = await statsInstance();
		const { headers } = await signInWithTestUser();
		const ctx = await auth.$context;
		const original = ctx.adapter.findMany.bind(ctx.adapter);
		const spy = vi
			.spyOn(ctx.adapter, "findMany")
			.mockImplementation(async (args) => {
				if (args.model !== "account") return original(args);
				const start = Number(
					args.where?.find((w) => w.field === "id")?.value ?? 0,
				);
				return Array.from(
					{ length: Math.min(100001 - start, args.limit ?? 0) },
					(_, i) => ({ id: String(start + i + 1), providerId: "demo" }),
				);
			});
		try {
			expect(
				(await auth.api.statsOverview({ headers })).loginChannels.demo,
			).toBe(100001);
		} finally {
			spy.mockRestore();
		}
	});
	it("counts only the last 30 UTC calendar days, including today", async () => {
		const { auth, signInWithTestUser } = await statsInstance();
		const { headers, user } = await signInWithTestUser();
		const ctx = await auth.$context;
		const now = new Date();
		const start = Date.UTC(
			now.getUTCFullYear(),
			now.getUTCMonth(),
			now.getUTCDate() - 29,
		);
		await ctx.adapter.update({
			model: "user",
			where: [{ field: "id", value: user.id }],
			update: { createdAt: new Date(start - 1) },
		});
		expect((await auth.api.statsOverview({ headers })).newUsers30d).toBe(0);
	});
});

/** @see https://github.com/cinagroup/cinaauth/blob/main/docs/content/docs/plugins/admin.mdx */
it("does not return a successful empty list on a failed user count", async () => {
	const { auth, signInWithTestUser } = await statsInstance();
	const { headers } = await signInWithTestUser();
	const ctx = await auth.$context;
	const spy = vi
		.spyOn(ctx.internalAdapter, "countTotalUsers")
		.mockRejectedValueOnce(new Error("unavailable"));
	try {
		const res = await auth.api.listUsers({
			headers,
			query: {},
			asResponse: true,
		});
		expect(res.status).toBe(503);
	} finally {
		spy.mockRestore();
	}
});

/** @see https://github.com/cinagroup/cinaauth/blob/main/docs/content/docs/plugins/admin.mdx */
describe("statistics source errors", () => {
	it("marks absent audit storage and distinguishes it from an empty enabled source", async () => {
		const { auth, signInWithTestUser } = await getTestInstance({
			plugins: [admin()],
		});
		const ctx = await auth.$context;
		const first = await signInWithTestUser();
		await ctx.internalAdapter.updateUser(first.user.id, { role: "admin" });
		const { headers } = await signInWithTestUser();
		expect(await auth.api.statsSecurityToday({ headers })).toMatchObject({
			unavailableSources: ["audit-log"],
			failedLoginsToday: 0,
		});
		const installed = await statsInstance();
		const actor = await installed.signInWithTestUser();
		expect(
			await installed.auth.api.statsSecurityToday({ headers: actor.headers }),
		).toMatchObject({ unavailableSources: [], failedLoginsToday: 0 });
	});
	it("does not publish zeroes for an audit storage permission error", async () => {
		const { auth, signInWithTestUser } = await statsInstance();
		const { headers } = await signInWithTestUser();
		const ctx = await auth.$context;
		const original = ctx.adapter.count.bind(ctx.adapter);
		const spy = vi
			.spyOn(ctx.adapter, "count")
			.mockImplementation((args) =>
				args.model === "auditLog"
					? Promise.reject(new Error("read denied"))
					: original(args),
			);
		try {
			await expect(auth.api.statsSecurityToday({ headers })).rejects.toThrow(
				"read denied",
			);
		} finally {
			spy.mockRestore();
		}
	});
	it("rejects a truncated wallet match set before reading users", async () => {
		const { auth, signInWithTestUser } = await statsInstance();
		const { headers } = await signInWithTestUser();
		const ctx = await auth.$context;
		const original = ctx.adapter.findMany.bind(ctx.adapter);
		const spy = vi
			.spyOn(ctx.adapter, "findMany")
			.mockImplementation(async (args) =>
				args.model === "walletAddress"
					? Array.from({ length: Math.min(1001, args.limit ?? 0) }, (_, i) => ({
							userId: String(i),
						}))
					: original(args),
			);
		try {
			const res = await auth.api.listUsers({
				headers,
				query: { searchField: "wallet", searchValue: "w" },
				asResponse: true,
			});
			expect(res.status).toBe(413);
			expect(await res.json()).toMatchObject({ code: "EXPORT_LIMIT_EXCEEDED" });
		} finally {
			spy.mockRestore();
		}
	});
});
