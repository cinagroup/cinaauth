"use client";

import { useQuery } from "@tanstack/react-query";
import {
	AlertTriangle,
	Building2,
	KeyRound,
	MonitorSmartphone,
	RefreshCw,
	ShieldAlert,
	ShieldCheck,
	UserPlus,
	UserRoundX,
	Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { ActiveUsersChart } from "@/components/charts/active-users-chart";
import { ChannelPie } from "@/components/charts/channel-pie";
import { CohortBars } from "@/components/charts/cohort-bars";
import { SignupLine } from "@/components/charts/signup-line";
import { StatCard } from "@/components/charts/stat-card";
import { PageHeader } from "@/components/layout/page-header";
import { Section } from "@/components/layout/section";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useSignupTrend } from "@/hooks/use-signup-trend";
import type { SecurityTodayDTO, StatsOverviewDTO } from "@/lib/cinaauth/dto";
import { fetchAdminJson } from "@/lib/client-api";
import { sumTrailingSignupWindow } from "@/lib/dashboard-metrics";
import { useI18n } from "@/lib/i18n/i18n-context";
import { isAuditAlerts } from "@/lib/operational-reads";

/** Percent change of `cur` vs `prev`. Returns null when prev is 0 (undefined). */
function pctChange(cur: number, prev: number): number | null {
	if (prev === 0) return cur === 0 ? 0 : null;
	return ((cur - prev) / prev) * 100;
}

function todayLabel(lang: "zh" | "en", day: string) {
	const d = new Date(day);
	return d.toLocaleDateString(lang === "zh" ? "zh-CN" : "en-US", {
		timeZone: "UTC",
		month: "short",
		day: "numeric",
	});
}

const EMPTY_OVERVIEW: StatsOverviewDTO = {
	totalUsers: 0,
	newUsers30d: 0,
	activeSessions: 0,
	organizationCount: 0,
	bannedCount: 0,
	usersWithout2FA: 0,
	loginChannels: {},
};
const EMPTY_SECURITY: SecurityTodayDTO = {
	failedLoginsToday: 0,
	otpRequestsToday: 0,
	geoAnomalyCount: 0,
};

export default function DashboardPage() {
	const { t, lang } = useI18n();
	const [day, setDay] = useState(() => new Date().toISOString().slice(0, 10));
	useEffect(() => {
		const roll = () => setDay(new Date().toISOString().slice(0, 10));
		const timer = setTimeout(
			roll,
			Math.max(1, Date.parse(day) + 86400000 - Date.now() + 5),
		);
		document.addEventListener("visibilitychange", roll);
		return () => {
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", roll);
		};
	}, [day]);
	// Client-side data fetching — the shell renders instantly (no SSR await on
	// cinaauth), so navigation to /dashboard is as fast as the other pages.
	// Each query is independent and caches in React Query.
	const overviewQuery = useQuery({
		queryKey: ["stats-overview", day],
		queryFn: async () => {
			const d = await fetchAdminJson<{
				ok?: boolean;
				data?: StatsOverviewDTO & { unavailableSources?: string[] };
			}>("/api/admin/stats/overview");
			if (
				!d.data ||
				(d.data.unavailableSources !== undefined &&
					(!Array.isArray(d.data.unavailableSources) ||
						!d.data.unavailableSources.every(
							(source) => typeof source === "string",
						))) ||
				!Number.isSafeInteger(d.data.totalUsers) ||
				d.data.totalUsers < 0 ||
				!Number.isSafeInteger(d.data.newUsers30d) ||
				d.data.newUsers30d < 0 ||
				!Number.isSafeInteger(d.data.activeSessions) ||
				d.data.activeSessions < 0 ||
				!Number.isSafeInteger(d.data.organizationCount) ||
				d.data.organizationCount < 0 ||
				!Number.isSafeInteger(d.data.bannedCount) ||
				d.data.bannedCount < 0 ||
				!Number.isSafeInteger(d.data.usersWithout2FA) ||
				d.data.usersWithout2FA < 0 ||
				!d.data.loginChannels ||
				typeof d.data.loginChannels !== "object" ||
				Array.isArray(d.data.loginChannels) ||
				Object.values(d.data.loginChannels).some(
					(n) => !Number.isSafeInteger(n) || n < 0,
				)
			)
				throw new Error("stats-overview");
			return d.data;
		},
		staleTime: 60_000,
	});
	const signupsQuery = useSignupTrend();
	const securityQuery = useQuery({
		queryKey: ["stats-security", day],
		queryFn: async () => {
			const d = await fetchAdminJson<{
				ok?: boolean;
				data?: SecurityTodayDTO & { unavailableSources?: string[] };
			}>("/api/admin/stats/security-today");
			if (
				!d.data ||
				(d.data.unavailableSources !== undefined &&
					(!Array.isArray(d.data.unavailableSources) ||
						!d.data.unavailableSources.every(
							(source) => typeof source === "string",
						))) ||
				!Number.isSafeInteger(d.data.failedLoginsToday) ||
				d.data.failedLoginsToday < 0 ||
				!Number.isSafeInteger(d.data.otpRequestsToday) ||
				d.data.otpRequestsToday < 0 ||
				!Number.isSafeInteger(d.data.geoAnomalyCount) ||
				d.data.geoAnomalyCount < 0
			)
				throw new Error("stats-security");
			return d.data;
		},
		staleTime: 60_000,
	});
	const alertsQuery = useQuery({
		queryKey: ["audit-alerts"],
		queryFn: async () => {
			const d = await fetchAdminJson<{ data?: unknown }>(
				"/api/admin/audit/alerts?windowHours=24&failThreshold=5",
			);
			if (!isAuditAlerts(d.data)) throw new Error("Invalid alert response");
			return d.data.flagged;
		},
		staleTime: 60_000,
	});

	const missing = overviewQuery.data?.unavailableSources ?? [];
	const auditMissing =
		securityQuery.data?.unavailableSources?.includes("audit-log");
	const ov = overviewQuery.data ?? EMPTY_OVERVIEW;
	const sec = securityQuery.data ?? EMPTY_SECURITY;
	const signupSeries = signupsQuery.isSuccess ? signupsQuery.data : [];
	const alerts = alertsQuery.isError ? [] : (alertsQuery.data ?? []);
	const ovLoading = overviewQuery.isLoading;
	const today = todayLabel(lang, day) + " UTC";
	const failures = (
		[
			["overview", overviewQuery],
			["signups", signupsQuery],
			["security", securityQuery],
			["alerts", alertsQuery],
		] as const
	).filter(([, query]) => query.isError);
	const hasDataError = failures.length > 0;
	const retryDashboard = () => {
		for (const [, query] of failures) void query.refetch();
	};
	// Derive deltas from the 30d signup series: compare last 7d vs prior 7d.
	const signups7d = sumTrailingSignupWindow(signupSeries, 7);
	const signupsPrev7d = sumTrailingSignupWindow(signupSeries, 7, 7);
	const signupsDelta = !signupsQuery.isSuccess
		? null
		: pctChange(signups7d, signupsPrev7d);
	const sparkSignups = signupSeries.slice(-14).map((p) => p.count);

	/** Skeleton placeholder matching the StatCard shape. */
	const StatSkeleton = () => (
		<div className="flex items-start justify-between gap-3 rounded-[var(--radius-lg)] border border-hairline bg-canvas p-5 shadow-card">
			<div className="w-full space-y-2">
				<Skeleton className="h-3 w-20" />
				<Skeleton className="h-7 w-16" />
			</div>
		</div>
	);

	return (
		<div className="space-y-6">
			<PageHeader
				title={t("dashboard.title")}
				description={`${t("dashboard.subtitle")} · ${today}`}
			/>
			{hasDataError && (
				<div
					role="alert"
					className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-warning/40 bg-warning-soft px-4 py-3 text-[14px] leading-5 text-body sm:flex-row sm:items-center sm:justify-between"
				>
					<span className="flex items-center gap-2">
						<AlertTriangle size={16} className="shrink-0 text-warning" />
						{t("dashboard.loadError")} ·{" "}
						{failures.map(([key]) => "stats-" + key).join(", ")}
					</span>
					<Button variant="secondary" size="sm" onClick={retryDashboard}>
						<RefreshCw size={15} />
						{t("error.retry")}
					</Button>
				</div>
			)}

			{(missing.length > 0 || auditMissing) && (
				<p className="text-sm text-mute">
					{t("dashboard.unavailable")}{" "}
					{[...missing, ...(auditMissing ? ["audit-log"] : [])].join(", ")}
				</p>
			)}
			{/* Users section */}
			<Section label={t("dashboard.section.users")}>
				<div className="grid grid-cols-2 gap-4 md:grid-cols-4">
					{ovLoading ? (
						<StatSkeleton />
					) : (
						<StatCard
							label={t("dashboard.totalUsers")}
							value={overviewQuery.isError ? "—" : ov.totalUsers}
							spark={sparkSignups}
							icon={Users}
						/>
					)}
					{ovLoading ? (
						<StatSkeleton />
					) : (
						<StatCard
							label={t("dashboard.activeUsers")}
							value={overviewQuery.isError ? "—" : ov.activeSessions}
							deltaLabel={today}
							icon={MonitorSmartphone}
						/>
					)}
					{ovLoading ? (
						<StatSkeleton />
					) : (
						<StatCard
							label={t("dashboard.newUsers30d")}
							value={overviewQuery.isError ? "—" : ov.newUsers30d}
							delta={signupsDelta ?? undefined}
							deltaLabel={t("dashboard.vsLastWeek")}
							spark={sparkSignups}
							icon={UserPlus}
							tone="info"
						/>
					)}
					{ovLoading ? (
						<StatSkeleton />
					) : (
						<StatCard
							label={t("dashboard.bannedCount")}
							value={overviewQuery.isError ? "—" : ov.bannedCount}
							icon={UserRoundX}
							tone="danger"
						/>
					)}
				</div>
			</Section>

			{/* User activity section — signature cohort chart */}
			<Section label={t("dashboard.section.activity")}>
				<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
					<Card>
						<CardHeader>
							<div className="text-[14px] leading-5 text-body">
								{t("dashboard.cohort.title")}
							</div>
							<div className="flex items-center gap-4 text-[12px] leading-4 text-mute">
								<span className="inline-flex items-center gap-1.5">
									<span className="inline-block h-2 w-2 rounded-[2px] bg-chart-1" />
									{t("dashboard.cohort.new")}
								</span>
								<span className="inline-flex items-center gap-1.5">
									<span className="inline-block h-2 w-2 rounded-[2px] bg-chart-2" />
									{t("dashboard.cohort.returning")}
								</span>
							</div>
						</CardHeader>
						<CardContent className="pt-0">
							<CohortBars days={14} />
						</CardContent>
					</Card>
					<Card>
						<CardHeader>
							<div className="text-[14px] leading-5 text-body">
								{t("dashboard.activeTrend.title")}
							</div>
							<div className="text-[12px] leading-4 text-mute">
								{t("dashboard.activeTrend.hint")}
							</div>
						</CardHeader>
						<CardContent className="pt-0">
							<ActiveUsersChart days={14} />
						</CardContent>
					</Card>
				</div>
			</Section>

			{/* Organizations + security section */}
			<Section label={t("dashboard.section.orgSecurity")}>
				<div className="grid grid-cols-2 gap-4 md:grid-cols-4">
					<StatCard
						label={t("dashboard.orgCount")}
						value={
							!overviewQuery.isSuccess || missing.includes("organization")
								? "—"
								: ov.organizationCount
						}
						icon={Building2}
					/>
					<StatCard
						label={t("dashboard.no2fa")}
						value={
							!overviewQuery.isSuccess || missing.includes("two-factor")
								? "—"
								: ov.usersWithout2FA
						}
						hint={t("dashboard.no2fa.hint")}
						icon={ShieldCheck}
						tone="warning"
					/>
					<StatCard
						label={t("dashboard.failedLogins")}
						value={
							!securityQuery.isSuccess || auditMissing
								? "—"
								: sec.failedLoginsToday
						}
						icon={ShieldAlert}
						tone="danger"
					/>
					<StatCard
						label={t("dashboard.otpRequests")}
						value={
							!securityQuery.isSuccess || auditMissing
								? "—"
								: sec.otpRequestsToday
						}
						icon={KeyRound}
						tone="info"
					/>
				</div>
			</Section>

			<Section label={t("dashboard.signupTrend")}>
				<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
					<Card>
						<CardHeader>
							<div className="text-[14px] leading-5 text-body">
								{t("dashboard.signupTrend")}
							</div>
						</CardHeader>
						<CardContent className="pt-0">
							{signupsQuery.isError ? "—" : <SignupLine data={signupSeries} />}
						</CardContent>
					</Card>
					<Card>
						<CardHeader>
							<div className="text-[14px] leading-5 text-body">
								{t("dashboard.channelDist")}
							</div>
							<div className="text-[12px] leading-4 text-mute">
								{t("dashboard.channelDist.hint")}
							</div>
						</CardHeader>
						<CardContent className="pt-0">
							{overviewQuery.isError ? (
								"—"
							) : (
								<ChannelPie channels={ov.loginChannels} />
							)}
						</CardContent>
					</Card>
				</div>
			</Section>

			{/* Security alerts — flagged actors from audit/alerts */}
			{alertsQuery.isSuccess && alerts.length === 0 && (
				<Section label={t("dashboard.securityAlerts")}>
					<p className="text-sm text-mute">
						{t("dashboard.securityAlerts.empty")}
					</p>
				</Section>
			)}
			{alerts.length > 0 && (
				<Section label={t("dashboard.securityAlerts")}>
					<Card>
						<CardContent className="pt-6">
							<div className="space-y-2">
								{alerts.map((a) => (
									<div
										key={a.actor}
										className="flex flex-wrap items-center justify-between gap-2 break-all rounded-[var(--radius-sm)] bg-error-soft px-4 py-2 text-[14px]"
									>
										<span className="font-medium text-ink">
											{t("dashboard.securityAlerts.actor")}: {a.actor}
										</span>
										<div className="flex items-center gap-4 text-body">
											<span>
												{t("dashboard.securityAlerts.failures")}:{" "}
												<strong className="text-error">{a.failures}</strong>
											</span>
										</div>
									</div>
								))}
							</div>
						</CardContent>
					</Card>
				</Section>
			)}
		</div>
	);
}
