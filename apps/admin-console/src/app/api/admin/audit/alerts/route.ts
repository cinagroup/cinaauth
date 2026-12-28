import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { maskAuditIp } from "@/lib/audit-ip";
import { requireAdminControlPermission } from "@/lib/auth-guard";
import { cinaauthFetch } from "@/lib/cinaauth/client";
import { resolveAdminSession } from "@/lib/cinaauth/session";
import { adminUpstreamResponseStatus } from "@/lib/cinaauth/upstream-response";
import { isAuditAlerts } from "@/lib/operational-reads";

/**
 * GET /api/admin/audit/alerts — proxy cinaauth's /audit/alerts endpoint.
 * Returns actors exceeding a failure threshold within a time window
 * (brute-force / suspicious activity detection).
 *
 * Query params: windowHours (default 24), failThreshold (default 5).
 */
export async function GET(request: NextRequest) {
	const session = await resolveAdminSession(request);
	if (!session) {
		return NextResponse.json({ ok: false }, { status: 403 });
	}
	try {
		requireAdminControlPermission(session, "security.audit.read");
	} catch (error) {
		return error as Response;
	}
	const qs = new URL(request.url).searchParams.toString();
	const cookie = request.headers.get("cookie") ?? "";
	const res = await cinaauthFetch(`/audit/alerts?${qs}`, { cookie });
	if (res.ok && !isAuditAlerts(res.data))
		return NextResponse.json(
			{ ok: false, error: { code: "INVALID_ALERTS" } },
			{ status: 502 },
		);
	if (res.ok && isAuditAlerts(res.data))
		for (const item of res.data.flagged) {
			if (
				(item.actor.includes(":") && /^[a-f\d:.]+$/i.test(item.actor)) ||
				/^\d+\.\d+\.\d+\.\d+$/.test(item.actor)
			)
				item.actor = maskAuditIp(item.actor);
		}
	return NextResponse.json(res, { status: adminUpstreamResponseStatus(res) });
}
