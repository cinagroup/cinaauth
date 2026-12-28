import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requireAdminControlPermission } from "@/lib/auth-guard";
import { cinaauthFetch } from "@/lib/cinaauth/client";
import { resolveAdminSession } from "@/lib/cinaauth/session";
import { adminUpstreamResponseStatus } from "@/lib/cinaauth/upstream-response";
import { requireRecentAdminAuthentication } from "@/lib/recent-auth-guard";

/**
 * POST /api/admin/users/batch — batch operation on multiple users.
 *
 * Body: { operationId: string, action: "ban" | "delete", userIds: string[] }
 *
 * Iterates over userIds and calls the corresponding cinaauth endpoint for
 * each. Not atomic — partial failures are reported. Authorization follows
 * the requested action and every accepted batch requires recent auth.
 */
export async function POST(request: NextRequest) {
	const session = await resolveAdminSession(request);
	if (!session) {
		return NextResponse.json({ ok: false }, { status: 403 });
	}

	let body: { operationId?: unknown; action?: string; userIds?: unknown };
	try {
		body = await request.json();
	} catch {
		return NextResponse.json(
			{ ok: false, error: "Invalid JSON body" },
			{ status: 400 },
		);
	}

	if (
		!body ||
		typeof body !== "object" ||
		(body.action !== "ban" && body.action !== "delete")
	) {
		return NextResponse.json(
			{ ok: false, error: `Unknown action: ${String(body?.action)}` },
			{ status: 400 },
		);
	}
	try {
		requireAdminControlPermission(
			session,
			body.action === "ban" ? "identity.user.ban" : "identity.user.delete",
		);
	} catch (e) {
		return e as Response;
	}
	const userIds = Array.isArray(body.userIds)
		? body.userIds.filter((u): u is string => typeof u === "string" && u !== "")
		: [];
	if (!userIds.length) {
		return NextResponse.json(
			{ ok: false, error: "No userIds provided" },
			{ status: 400 },
		);
	}
	if (
		!Array.isArray(body.userIds) ||
		userIds.length !== body.userIds.length ||
		userIds.some((id) => !id.trim() || id.length > 256) ||
		new Set(userIds).size !== userIds.length
	) {
		return NextResponse.json(
			{ ok: false, error: "Invalid or duplicate targets" },
			{ status: 400 },
		);
	}
	if (userIds.length > 100) {
		return NextResponse.json(
			{ ok: false, error: "Too many userIds (max 100 per batch)" },
			{ status: 400 },
		);
	}
	try {
		await requireRecentAdminAuthentication(request, session);
	} catch (e) {
		return e as Response;
	}

	const { operationId, action } = body;
	if (
		typeof operationId !== "string" ||
		!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(operationId)
	)
		return NextResponse.json(
			{ ok: false, error: "An operation ID is required" },
			{ status: 400 },
		);
	const cookie = request.headers.get("cookie") ?? "";
	const results: {
		userId: string;
		ok: boolean;
		state: "completed" | "failed" | "unknown";
	}[] = [];
	let rejection: { status: number; error: unknown } | undefined;
	for (const userId of userIds) {
		if (userId === session.userId || rejection) {
			results.push({ userId, ok: false, state: "failed" });
			continue;
		}
		try {
			const res = await cinaauthFetch(
				action === "ban" ? "/admin/ban-user" : "/admin/remove-user",
				{
					method: "POST",
					cookie,
					headers: { "x-cinaauth-batch-id": operationId },
					body:
						action === "ban"
							? { userId, banReason: "Batch ban", notify: false }
							: { userId },
				},
			);
			const status = adminUpstreamResponseStatus(res);
			if (!res.ok && (status === 401 || status === 403))
				rejection = { status, error: res.error };
			const rejected = [400, 401, 403, 404, 422, 429].includes(
				res.error?.status ?? 0,
			);
			results.push({
				userId,
				ok: res.ok,
				state: res.ok ? "completed" : rejected ? "failed" : "unknown",
			});
		} catch {
			results.push({ userId, ok: false, state: "unknown" });
		}
	}
	const failed = results.filter((r) => r.state === "failed").length;
	const unknown = results.filter((r) => r.state === "unknown").length;
	return NextResponse.json(
		{
			ok: failed + unknown === 0,
			error: rejection?.error,
			data: {
				operationId,
				total: results.length,
				succeeded: results.length - failed - unknown,
				failed,
				unknown,
				results,
			},
		},
		{
			status: rejection?.status ?? 200,
			headers: { "Cache-Control": "no-store" },
		},
	);
}
