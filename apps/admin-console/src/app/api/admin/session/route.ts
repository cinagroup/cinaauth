import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { hasAdminRole, resolveAdminSession } from "@/lib/cinaauth/session";

/**
 * GET /api/admin/session
 *
 * Second-layer access enforcement (the Route-Handler layer, on top of the edge
 * middleware). Distinguishes no session (401), insufficient role (403) and an unavailable authority (503). The client (Topbar,
 * RoleGuard) also consumes this to drive role-based UI.
 *
 * Impersonation exception: while impersonating, the session presents the
 * TARGET user's role (usually "user"), so a strict role gate would hide the
 * session from the ImpersonateBanner and leave no way to stop impersonating.
 * We return the session when impersonatedBy is set; RoleGuard still gates
 * admin UI by role, and every other admin route keeps its own role check.
 */
export async function GET(request: NextRequest) {
	let session: Awaited<ReturnType<typeof resolveAdminSession>>;
	try {
		session = await resolveAdminSession(request, true);
	} catch {
		return NextResponse.json(
			{ ok: false, error: { code: "AUTH_UNAVAILABLE" } },
			{ status: 503, headers: { "cache-control": "no-store" } },
		);
	}
	if (!session)
		return NextResponse.json(
			{ ok: false, error: { code: "UNAUTHORIZED" } },
			{ status: 401, headers: { "cache-control": "no-store" } },
		);
	if (!hasAdminRole(session.role) && !session.impersonatedBy) {
		return NextResponse.json(
			{ ok: false, error: { code: "FORBIDDEN", message: "Insufficient role" } },
			{ status: 403 },
		);
	}
	return NextResponse.json(
		{ ok: true, data: session },
		{ headers: { "cache-control": "no-store" } },
	);
}
