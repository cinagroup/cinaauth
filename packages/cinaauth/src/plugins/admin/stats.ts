import type { AuthContext } from "@cinaauth/core";
import { createAuthEndpoint } from "@cinaauth/core/api";
import type { CleanedWhere } from "@cinaauth/core/db/adapter";
import { APIError } from "@cinaauth/core/error";
import * as z from "zod";
import { scanPages } from "../../db/scan-pages";
import { ADMIN_ERROR_CODES } from "./error-codes";
import { hasPermission } from "./has-permission";
import { adminMiddleware } from "./routes";
import type { AdminOptions } from "./types";

/** Build a fully-populated CleanedWhere eq clause. */
function eq(field: string, value: string | number | boolean): CleanedWhere {
	return { field, operator: "eq", value, connector: "AND", mode: "sensitive" };
}

/** Build a fully-populated CleanedWhere gte clause. */
function gte(field: string, value: Date): CleanedWhere {
	return { field, operator: "gte", value, connector: "AND", mode: "sensitive" };
}

/** Throw FORBIDDEN if the session role lacks stats:read. */
function requireStatsRead(
	opts: AdminOptions,
	ctx: { context: { session: { user: { id: string; role?: string } } } },
): void {
	const ok = hasPermission({
		userId: ctx.context.session.user.id,
		role: ctx.context.session.user.role,
		options: opts,
		permissions: { stats: ["read"] },
	});
	if (!ok) {
		throw APIError.from(
			"FORBIDDEN",
			ADMIN_ERROR_CODES.YOU_ARE_NOT_ALLOWED_TO_LIST_USERS,
		);
	}
}

const DAY_MS = 86_400_000;
function utcStart(now: Date, days: number) {
	return new Date(
		Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
			(days - 1) * DAY_MS,
	);
}
function windowBounds(field: string, now: Date, days: number): CleanedWhere[] {
	return [
		gte(field, utcStart(now, days)),
		{ ...gte(field, now), operator: "lte" },
	];
}
async function aggregateLoginChannels(adapter: AuthContext["adapter"]) {
	const channels = new Map<string, number>([
		["emailPassword", 0],
		["github", 0],
		["siwe", 0],
	]);
	await scanPages<{ providerId: string }>(
		adapter,
		"account",
		["providerId"],
		[],
		(account) => {
			const provider =
				account.providerId === "credential"
					? "emailPassword"
					: account.providerId.trim();
			if (provider) channels.set(provider, (channels.get(provider) ?? 0) + 1);
		},
	);
	return Object.fromEntries(channels);
}

/**
 * ### Endpoint
 *
 * GET `/admin/stats/overview`
 *
 * Aggregated totals for the admin dashboard plus linked-account provider
 * distribution, derived from every account-table `providerId`. Requires the
 * `stats:read` permission.
 *
 * **server:** `auth.api.statsOverview`
 */
export const statsOverview = (opts: AdminOptions) =>
	createAuthEndpoint(
		"/admin/stats/overview",
		{
			method: "GET",
			use: [adminMiddleware],
			metadata: {
				openapi: {
					operationId: "statsOverview",
					summary: "Dashboard overview stats",
				},
			},
		},
		async (ctx) => {
			requireStatsRead(opts, ctx);
			const adapter = ctx.context.adapter;
			const now = new Date();
			const organization = ctx.context.hasPlugin("organization");
			const twoFactor = ctx.context.hasPlugin("two-factor");
			const unavailableSources = [
				...(!organization ? ["organization"] : []),
				...(!twoFactor ? ["two-factor"] : []),
			];
			const [
				totalUsers,
				newUsers30d,
				activeSessions,
				organizationCount,
				bannedCount,
				usersWithout2FA,
				loginChannels,
			] = await Promise.all([
				adapter.count({ model: "user" }),
				adapter.count({
					model: "user",
					where: windowBounds("createdAt", now, 30),
				}),
				adapter.count({
					model: "session",
					where: [{ field: "expiresAt", operator: "gt", value: now }],
				}),
				organization ? adapter.count({ model: "organization" }) : 0,
				adapter.count({ model: "user", where: [eq("banned", true)] }),
				twoFactor
					? adapter.count({
							model: "user",
							where: [eq("twoFactorEnabled", false)],
						})
					: 0,
				aggregateLoginChannels(adapter),
			]);
			return ctx.json({
				unavailableSources,
				totalUsers,
				newUsers30d,
				activeSessions,
				organizationCount,
				bannedCount,
				usersWithout2FA,
				loginChannels,
			});
		},
	);

const signupsQuerySchema = z.object({
	range: z.enum(["7d", "30d"]).optional().default("30d"),
});

/**
 * ### Endpoint
 *
 * GET `/admin/stats/signups`
 *
 * Daily signup counts for the last 7 or 30 days (trend line). Requires
 * `stats:read`.
 *
 * **server:** `auth.api.statsSignups`
 */
export const statsSignups = (opts: AdminOptions) =>
	createAuthEndpoint(
		"/admin/stats/signups",
		{
			method: "GET",
			use: [adminMiddleware],
			query: signupsQuerySchema,
			metadata: {
				openapi: {
					operationId: "statsSignups",
					summary: "Signup trend",
				},
			},
		},
		async (ctx) => {
			requireStatsRead(opts, ctx);
			const days = ctx.query?.range === "7d" ? 7 : 30;
			const now = new Date();
			const buckets = new Map<string, number>();
			for (let i = days - 1; i >= 0; i--)
				buckets.set(
					new Date(now.getTime() - i * DAY_MS).toISOString().slice(0, 10),
					0,
				);
			await scanPages<{ createdAt: Date | string }>(
				ctx.context.adapter,
				"user",
				["createdAt"],
				windowBounds("createdAt", now, days),
				(user) => {
					const day = new Date(user.createdAt).toISOString().slice(0, 10);
					if (buckets.has(day)) buckets.set(day, (buckets.get(day) ?? 0) + 1);
				},
			);
			return ctx.json({
				range: days === 7 ? "7d" : "30d",
				data: [...buckets.entries()].map(([date, count]) => ({
					date,
					count,
				})),
			});
		},
	);

/**
 * ### Endpoint
 *
 * GET `/admin/stats/security-today`
 *
 * Today's security metrics from the audit log: failed logins, OTP send
 * requests, and risk-category events. Falls back to 0 when the audit-log
 * plugin (and thus the `auditLog` table) is not installed. Requires
 * `stats:read`.
 *
 * **server:** `auth.api.statsSecurityToday`
 */
export const statsSecurityToday = (opts: AdminOptions) =>
	createAuthEndpoint(
		"/admin/stats/security-today",
		{
			method: "GET",
			use: [adminMiddleware],
			metadata: {
				openapi: {
					operationId: "statsSecurityToday",
					summary: "Today's security metrics",
				},
			},
		},
		async (ctx) => {
			requireStatsRead(opts, ctx);
			const hasAudit = ctx.context.hasPlugin("audit-log");
			const bounds = windowBounds("timestamp", new Date(), 1);
			const count = (filters: CleanedWhere[]) =>
				hasAudit
					? ctx.context.adapter.count({
							model: "auditLog",
							where: [...filters, ...bounds],
						})
					: 0;
			const [failedLogins, otpRequests, geoAnomaly] = await Promise.all([
				count([eq("action", "user.login"), eq("result", "failure")]),
				count([eq("action", "user.otp_send")]),
				count([eq("category", "risk")]),
			]);

			return ctx.json({
				unavailableSources: hasAudit ? [] : ["audit-log"],
				failedLoginsToday: failedLogins,
				otpRequestsToday: otpRequests,
				geoAnomalyCount: geoAnomaly,
			});
		},
	);
