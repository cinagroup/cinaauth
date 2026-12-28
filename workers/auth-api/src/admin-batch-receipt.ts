import { hasAdminControlPermission } from "@cinaauth/auth-web-contract";
import type { AuthContext, CinaAuthPlugin } from "cinaauth";

/** Shared across Worker instances. The unique item key is the write claim. */
export const adminBatchReceipts = {
	id: "admin-batch-receipts",
	schema: {
		adminBatchReceipt: {
			fields: {
				itemKey: { type: "string", required: true, unique: true },
				action: { type: "string", required: true },
				complete: { type: "boolean", required: true },
				createdAt: { type: "date", required: true, index: true },
			},
		},
	},
} satisfies CinaAuthPlugin;

type BatchContext = {
	actor: { id: string; role?: string | null } | null;
	adapter: Pick<
		AuthContext["adapter"],
		"create" | "findOne" | "update" | "delete"
	>;
};

const problem = (code: string, status: number) =>
	Response.json({ code }, { status });

/**
 * Claim one admin operation before invoking the normal, governed handler.
 * A crash after a write is ambiguous. Keep the claim until reconciliation
 * instead of allowing a retried request to revoke a second set of sessions.
 */
export async function withBatchReceipt({
	request,
	resolve,
	handle,
}: {
	request: Request;
	resolve: () => Promise<BatchContext>;
	handle: () => Promise<Response>;
}): Promise<Response> {
	const operationId = request.headers.get("x-cinaauth-batch-id");
	if (!operationId || request.method !== "POST") return handle();
	const path = new URL(request.url).pathname;
	const action =
		path === "/api/auth/admin/ban-user"
			? "ban"
			: path === "/api/auth/admin/remove-user"
				? "delete"
				: null;
	if (!action) return handle();
	if (!/^[a-f0-9-]{36}$/i.test(operationId))
		return problem("INVALID_BATCH", 400);
	const body: unknown = await request
		.clone()
		.json()
		.catch(() => null);
	if (
		!body ||
		typeof body !== "object" ||
		!("userId" in body) ||
		typeof body.userId !== "string" ||
		!body.userId ||
		body.userId.length > 256
	)
		return problem("INVALID_TARGET", 400);
	const { actor, adapter } = await resolve();
	if (
		!actor ||
		actor.id === body.userId ||
		!hasAdminControlPermission(
			actor.role,
			action === "ban" ? "identity.user.ban" : "identity.user.delete",
		)
	)
		return problem("FORBIDDEN", 403);
	const model = "adminBatchReceipt";
	const itemKey = JSON.stringify([actor.id, operationId, body.userId]);
	const where = [{ field: "itemKey", value: itemKey }];
	try {
		await adapter.create({
			model,
			data: { itemKey, action, complete: false, createdAt: new Date() },
		});
	} catch {
		const existing = await adapter.findOne<{
			action: string;
			complete: boolean;
		}>({ model, where });
		if (!existing) return problem("RECEIPT_UNAVAILABLE", 503);
		if (existing.action !== action || !existing.complete)
			return problem("BATCH_UNCONFIRMED", 409);
		return Response.json({ success: true, replayed: true });
	}
	const response = await handle();
	if (response.ok) {
		await adapter.update({ model, where, update: { complete: true } });
	} else if ([400, 401, 403, 404, 422, 429].includes(response.status)) {
		// The handler explicitly rejected this item before mutation.
		await adapter.delete({ model, where });
	}
	return response;
}
