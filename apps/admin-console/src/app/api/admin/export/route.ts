import { hasAdminControlPermission } from "@cinaauth/auth-web-contract";
import type { NextRequest } from "next/server";
import { maskAuditIp } from "@/lib/audit-ip";
import { cinaauthFetch } from "@/lib/cinaauth/client";
import { resolveAdminSession } from "@/lib/cinaauth/session";
import {
	adminResponseHeaders,
	adminUpstreamResponseStatus,
} from "@/lib/cinaauth/upstream-response";
import { requireRecentAdminAuthentication } from "@/lib/recent-auth-guard";

type ExportKind = "audit" | "users";

const esc = (v: unknown): string => {
	const raw = v == null ? "" : String(v);
	// Spreadsheet applications can execute user-controlled fields beginning
	// with formula sigils. A leading apostrophe keeps the value as text.
	const s = /^\s*[=+\-@]/.test(raw) ? `'${raw}` : raw;
	return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Validate and mask each row before retaining the serialized CSV line. */
function maskIpsInCsv(csv: string): string | null {
	const lines: string[] = [];
	let width = 0,
		ipCol = -1;
	function append(row: string[]) {
		if (!lines.length) {
			width = row.length;
			ipCol = row.indexOf("actorIp");
			if (width < 2 || ipCol < 0 || row.lastIndexOf("actorIp") !== ipCol)
				return false;
		} else {
			if (row.length !== width) return false;
			row[ipCol] = maskAuditIp(row[ipCol]);
		}
		lines.push(row.map(esc).join(","));
		return true;
	}
	let row: string[] = [];
	let field = "";
	let quoted = false;

	for (let index = 0; index < csv.length; index += 1) {
		const character = csv[index];
		if (quoted) {
			if (character === '"' && csv[index + 1] === '"') {
				field += '"';
				index += 1;
			} else if (character === '"') {
				if (
					csv[index + 1] !== undefined &&
					![",", "\n", "\r"].includes(csv[index + 1])
				)
					return null;
				quoted = false;
			} else {
				field += character;
			}
			continue;
		}

		if (character === '"' && field.length === 0) {
			quoted = true;
		} else if (character === ",") {
			row.push(field);
			field = "";
		} else if (character === "\n" || character === "\r") {
			if (character === "\r" && csv[index + 1] === "\n") index += 1;
			row.push(field);
			if (!append(row)) return null;
			row = [];
			field = "";
		} else {
			field += character;
		}
	}

	if (quoted) return null;
	if (field.length > 0 || row.length > 0) {
		row.push(field);
		if (!append(row)) return null;
	}
	return lines.length ? lines.join("\n") : null;
}

const createAuditedCsvResponse = async ({
	csv,
	kind,
	cookie,
}: {
	csv: string;
	kind: ExportKind;
	cookie: string;
}) => {
	// `/audit/export` is captured by the Auth plugin's after hook. The users
	// export exists only in this BFF, so it needs an explicit audit event.
	if (kind === "users") {
		const audit = await cinaauthFetch("/audit/log", {
			method: "POST",
			cookie,
			body: {
				category: "admin",
				action: "admin.export_csv",
				result: "success",
				actorSite: "admin",
				targetType: "user",
				metadata: { kind },
			},
		});
		if (!audit.ok) {
			const status = adminUpstreamResponseStatus(audit);
			if (status !== 502) {
				return Response.json(audit, {
					status,
					headers: adminResponseHeaders(audit),
				});
			}
			return new Response("audit unavailable", {
				status: 502,
				headers: { "cache-control": "no-store" },
			});
		}
	}

	return new Response(csv, {
		headers: {
			"cache-control": "no-store",
			"content-type": "text/csv; charset=utf-8",
			"content-disposition": `attachment; filename="${kind}-${Date.now()}.csv"`,
			"x-content-type-options": "nosniff",
		},
	});
};

/**
 * GET /api/admin/export?kind=users|audit
 *
 * Stream the filtered data as CSV. For `users` we map the JSON list-users
 * response to CSV; for `audit` cinaauth already returns CSV text from
 * /audit/export (we forward it).
 */
export async function GET(request: NextRequest) {
	const session = await resolveAdminSession(request);
	if (!session)
		return new Response("unauthorized", {
			status: 401,
			headers: { "cache-control": "no-store" },
		});
	if (!hasAdminControlPermission(session.role, "security.audit.export")) {
		return new Response("forbidden", { status: 403 });
	}
	try {
		await requireRecentAdminAuthentication(request, session);
	} catch (e) {
		return e as Response;
	}
	const { searchParams } = new URL(request.url);
	const kind = searchParams.get("kind") ?? "users";
	const cookie = request.headers.get("cookie") ?? "";

	if (kind === "audit") {
		const res = await cinaauthFetch<string>(`/audit/export?${searchParams}`, {
			responseType: "csv",
			cookie,
		});
		// Fail loudly: a silent empty CSV reads as "no audit rows", which is a
		// dangerous conclusion to hand an auditor when the upstream call failed.
		if (!res.ok || typeof res.data !== "string") {
			const status = adminUpstreamResponseStatus(res);
			if (status !== 502) {
				return Response.json(res, {
					status,
					headers: adminResponseHeaders(res),
				});
			}
			return new Response("upstream error", {
				status: 502,
				headers: { "cache-control": "no-store" },
			});
		}
		// Mask IP addresses in the exported CSV for privacy.
		const csv = maskIpsInCsv(res.data);
		if (csv === null)
			return new Response("invalid CSV", {
				status: 502,
				headers: { "cache-control": "no-store" },
			});
		return createAuditedCsvResponse({ csv, kind: "audit", cookie });
	}

	// users
	searchParams.set("limit", "10001");
	searchParams.set("offset", "0");
	const res = await cinaauthFetch<{
		users: Record<string, unknown>[];
		total: number;
	}>(`/admin/list-users?${searchParams}`, { cookie });
	if (!res.ok) {
		const status = adminUpstreamResponseStatus(res);
		if (status !== 502) {
			return Response.json(res, { status, headers: adminResponseHeaders(res) });
		}
		return new Response("upstream error", {
			status: 502,
			headers: { "cache-control": "no-store" },
		});
	}
	if (!Array.isArray(res.data?.users))
		return new Response("upstream error", {
			status: 502,
			headers: { "cache-control": "no-store" },
		});
	const { users, total } = res.data;
	if (total > 10000 || users.length > 10000)
		return Response.json(
			{ ok: false, error: { code: "EXPORT_LIMIT_EXCEEDED" } },
			{ status: 413, headers: { "cache-control": "no-store" } },
		);
	if (
		total !== users.length ||
		users.some((u) => !u.id) ||
		new Set(users.map((u) => u.id)).size !== users.length
	)
		return new Response("Incomplete export", {
			status: 502,
			headers: { "cache-control": "no-store" },
		});
	const cols = ["id", "email", "name", "role", "banned", "createdAt"];
	const lines = [
		cols.join(","),
		...res.data.users.map((u) => cols.map((c) => esc(u[c])).join(",")),
	];
	return createAuditedCsvResponse({
		csv: lines.join("\n"),
		kind: "users",
		cookie,
	});
}
