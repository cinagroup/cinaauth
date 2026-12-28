import type { OrgDTO } from "@/lib/cinaauth/dto";

const record = (value: unknown): value is Record<string, unknown> =>
	!!value && typeof value === "object";

/** Accept both Worker list formats, without inventing aggregate counts. */
export function organizationRows(data: unknown): OrgDTO[] {
	const rows = record(data) && !Array.isArray(data) ? data.organizations : data;
	if (
		!Array.isArray(rows) ||
		!rows.every(
			(o: unknown) =>
				record(o) &&
				typeof o.id === "string" &&
				o.id.length > 0 &&
				typeof o.name === "string" &&
				typeof o.slug === "string" &&
				typeof o.createdAt === "string" &&
				Number.isFinite(Date.parse(o.createdAt)) &&
				(o.membersCount == null || typeof o.membersCount === "number"),
		)
	)
		throw new Error("Invalid organization list");
	return rows;
}

export type AuditAlerts = {
	windowHours: number;
	failThreshold: number;
	flagged: { actor: string; failures: number }[];
};

/** Validate the aggregation without recomputing the Worker's time window. */
export function isAuditAlerts(data: unknown): data is AuditAlerts {
	return (
		record(data) &&
		typeof data.windowHours === "number" &&
		data.windowHours > 0 &&
		typeof data.failThreshold === "number" &&
		data.failThreshold > 0 &&
		Array.isArray(data.flagged) &&
		data.flagged.every(
			(item: unknown) =>
				record(item) &&
				typeof item.actor === "string" &&
				item.actor.length > 0 &&
				typeof item.failures === "number" &&
				Number.isSafeInteger(item.failures) &&
				item.failures > 0,
		)
	);
}
