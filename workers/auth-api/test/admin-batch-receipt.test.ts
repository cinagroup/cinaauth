import { getTestInstance } from "cinaauth/test";
import { describe, expect, it, vi } from "vitest";
import {
	adminBatchReceipts,
	withBatchReceipt,
} from "../src/admin-batch-receipt";

/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/src/app/api/admin/users/batch/route.ts */
describe("durable admin item receipts", () => {
	async function fixture() {
		const { auth } = await getTestInstance({ plugins: [adminBatchReceipts] });
		const { adapter } = await auth.$context;
		const operationId = crypto.randomUUID();
		const run = (
			handle: () => Promise<Response>,
			userId = "target",
			path = "ban-user",
			role = "super_admin",
		) =>
			withBatchReceipt({
				request: new Request("https://auth.test/api/auth/admin/" + path, {
					method: "POST",
					headers: {
						"x-cinaauth-batch-id": operationId,
						"content-type": "application/json",
					},
					body: JSON.stringify({ userId }),
				}),
				resolve: async () => ({ actor: { id: "actor", role }, adapter }),
				handle,
			});
		return run;
	}
	it("replays a completed item without reapplying it, even concurrently", async () => {
		const run = await fixture();
		const handle = vi.fn(async () => Response.json({ success: true }));
		await Promise.all([run(handle), run(handle)]);
		expect((await run(handle)).status).toBe(200);
		expect(handle).toHaveBeenCalledTimes(1);
		expect((await run(handle, "target", "remove-user")).status).toBe(409);
		expect(
			(await run(handle, "target", "remove-user", "security_admin")).status,
		).toBe(403);
		expect(handle).toHaveBeenCalledTimes(1);
		expect((await run(handle, "second")).status).toBe(200);
		expect(handle).toHaveBeenCalledTimes(2);
	});
	it("keeps indeterminate items locked after a lost response", async () => {
		const run = await fixture();
		const handle = vi.fn(async () => {
			throw new Error("lost");
		});
		await expect(run(handle)).rejects.toThrow("lost");
		expect((await run(handle)).status).toBe(409);
		expect(handle).toHaveBeenCalledTimes(1);
	});
	it("allows explicit retry after rejection, never after a server fault", async () => {
		const run = await fixture();
		const handle = vi
			.fn()
			.mockResolvedValueOnce(Response.json({}, { status: 400 }))
			.mockResolvedValueOnce(Response.json({}, { status: 502 }));
		expect((await run(handle)).status).toBe(400);
		expect((await run(handle)).status).toBe(502);
		expect((await run(handle)).status).toBe(409);
		expect(handle).toHaveBeenCalledTimes(2);
	});
});
