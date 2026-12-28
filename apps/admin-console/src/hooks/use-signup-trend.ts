"use client";
import { useQuery } from "@tanstack/react-query";
import type { SignupPointDTO } from "@/lib/cinaauth/dto";
import { fetchAdminJson } from "@/lib/client-api";

/** Shared by the summary, trend line and cohort bars. */
export function useSignupTrend() {
	return useQuery({
		queryKey: ["stats-signups", "30d", new Date().toISOString().slice(0, 10)],
		queryFn: async () => {
			const d = await fetchAdminJson<{ data?: { data?: SignupPointDTO[] } }>(
				"/api/admin/stats/signups?range=30d",
			);
			const points = d.data?.data;
			if (
				!Array.isArray(points) ||
				points.length !== 30 ||
				!points.every(
					(p) =>
						typeof p.date === "string" &&
						Number.isSafeInteger(p.count) &&
						p.count >= 0,
				)
			)
				throw new Error("stats-signups");
			return points;
		},
		staleTime: 60000,
	});
}
