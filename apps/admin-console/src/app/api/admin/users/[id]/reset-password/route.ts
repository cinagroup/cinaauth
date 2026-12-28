import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireAdmin, requireAdminControlPermission } from "@/lib/auth-guard";
import { cinaauthFetch } from "@/lib/cinaauth/client";
import { adminUpstreamResponseStatus } from "@/lib/cinaauth/upstream-response";
import { requireRecentAdminAuthentication } from "@/lib/recent-auth-guard";
import { resetPasswordIssue } from "@/lib/reset-password";

/**
 * POST /api/admin/users/[id]/reset-password — admin sets a new password for a
 * user. Forwards to cinaauth's /admin/set-user-password (super_admin only).
 */
export async function POST(
	request: NextRequest,
	{ params }: { params: Promise<{ id: string }> },
) {
	const { id } = await params;
	const session = await requireAdmin(request).catch((e: Response) => e);
	if (session instanceof Response) return session;
	try {
		requireAdminControlPermission(session, "identity.user.reset-password");
	} catch (e) {
		return e as Response;
	}

	const body = await request.json().catch(() => ({}));
	const newPassword: unknown = (body as { newPassword?: unknown } | null)
		?.newPassword;
	const issue = resetPasswordIssue(newPassword);
	if (issue)
		return NextResponse.json(
			{
				ok: false,
				error: {
					code: "BAD_REQUEST",
					message:
						issue === "length"
							? "Password must be 8-128 characters"
							: "Password must contain letters and numbers",
				},
			},
			{ status: 400 },
		);
	try {
		await requireRecentAdminAuthentication(request, session);
	} catch (e) {
		return e as Response;
	}

	const cookie = request.headers.get("cookie") ?? "";
	const res = await cinaauthFetch("/admin/set-user-password", {
		method: "POST",
		body: { userId: id, newPassword },
		cookie,
	});
	return NextResponse.json(res, { status: adminUpstreamResponseStatus(res) });
}
