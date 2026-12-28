import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { maskAuditIp } from "@/lib/audit-ip";
import { requireAdminControlPermission } from "@/lib/auth-guard";
import { cinaauthFetch } from "@/lib/cinaauth/client";
import { resolveAdminSession } from "@/lib/cinaauth/session";
import {
	adminResponseHeaders,
	adminUpstreamResponseStatus,
} from "@/lib/cinaauth/upstream-response";

/** GET /api/admin/audit — proxy /audit/list (second-layer guard). */
export async function GET(request: NextRequest) {
	const session = await resolveAdminSession(request);
	if (!session) {
		return NextResponse.json({ ok: false }, { status: 401 });
	}
	try {
		requireAdminControlPermission(session, "security.audit.read");
	} catch (error) {
		return error as Response;
	}
	const qs = new URL(request.url).searchParams.toString();
	const cookie = request.headers.get("cookie") ?? "";
	const res = await cinaauthFetch<{ rows: Record<string, unknown>[] }>(
		`/audit/list?${qs}`,
		{ cookie },
	);
	if (res.ok && Array.isArray(res.data?.rows)) {
		res.data.rows = res.data.rows.map((row) => ({
			...row,
			actorIp: maskAuditIp(row.actorIp),
		}));
	}
	return NextResponse.json(res, {
		status: adminUpstreamResponseStatus(res),
		headers: adminResponseHeaders(res),
	});
}
