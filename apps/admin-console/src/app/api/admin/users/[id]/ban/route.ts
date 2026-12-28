import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireAdmin, requireAdminControlPermission } from "@/lib/auth-guard";
import { cinaauthFetch } from "@/lib/cinaauth/client";
import { adminUpstreamResponseStatus } from "@/lib/cinaauth/upstream-response";
import { requireRecentAdminAuthentication } from "@/lib/recent-auth-guard";

/** POST /api/admin/users/[id]/ban — ban user (7d/30d/permanent + reason). */
export async function POST(
	request: NextRequest,
	{ params }: { params: Promise<{ id: string }> },
) {
	const { id } = await params;
	const session = await requireAdmin(request).catch((e: Response) => e);
	if (session instanceof Response) return session;
	try {
		requireAdminControlPermission(session, "identity.user.ban");
	} catch (e) {
		return e as Response;
	}
	if (id === session.userId) {
		return NextResponse.json(
			{
				ok: false,
				error: { code: "SELF_TARGET", message: "Cannot ban your own account" },
			},
			{ status: 400 },
		);
	}
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json(
			{ ok: false, error: { code: "BAD_BODY", message: "Invalid JSON" } },
			{ status: 400 },
		);
	}
	// A stale client sending expirationTime must never silently create a permanent ban.
	if (
		!body ||
		typeof body !== "object" ||
		!("duration" in body) ||
		(body.duration !== "7d" &&
			body.duration !== "30d" &&
			body.duration !== "permanent") ||
		("banReason" in body && typeof body.banReason !== "string") ||
		Object.keys(body).some(
			(key) => !["duration", "banReason", "userId"].includes(key),
		)
	) {
		return NextResponse.json(
			{
				ok: false,
				error: {
					code: "BAD_BODY",
					message:
						"Choose a ban duration (7d, 30d or permanent) and an optional text reason.",
				},
			},
			{ status: 400 },
		);
	}
	try {
		await requireRecentAdminAuthentication(request, session);
	} catch (e) {
		return e as Response;
	}
	const cookie = request.headers.get("cookie") ?? "";
	const { duration } = body;
	const res = await cinaauthFetch("/admin/ban-user", {
		method: "POST",
		body: {
			userId: id,
			...("banReason" in body ? { banReason: body.banReason } : {}),
			...(duration === "permanent"
				? {}
				: { banExpiresIn: (duration === "7d" ? 7 : 30) * 86400 }),
		},
		cookie,
	});
	return NextResponse.json(res, { status: adminUpstreamResponseStatus(res) });
}
