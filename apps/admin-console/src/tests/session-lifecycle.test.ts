import { afterEach, describe, expect, it, vi } from "vitest";
import { checkSession, confirmSignOut } from "@/lib/cinaauth/sign-out";

const initial = {
	userId: "root",
	role: "super_admin",
	activeOrganizationId: "org",
	impersonatedBy: null,
};
afterEach(() => vi.unstubAllGlobals());
/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/src/app/api/auth/sign-out/route.ts */
describe("session lifecycle", () => {
	it.each([502, 403, 200])(
		"does not confirm a failed logout with status %i",
		async (status) => {
			vi.stubGlobal(
				"fetch",
				vi
					.fn()
					.mockResolvedValueOnce(Response.json({ success: false }, { status }))
					.mockResolvedValueOnce(Response.json({ ok: true, data: initial })),
			);
			expect(await confirmSignOut()).toBe(false);
		},
	);
	it("fails closed offline", async () => {
		vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
		expect(await confirmSignOut()).toBe(false);
	});
	it("accepts a confirmed logout", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(Response.json({ success: true })),
		);
		expect(await confirmSignOut()).toBe(true);
	});
	it("accepts a lost response only after confirming there is no session", async () => {
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockRejectedValueOnce(new Error())
				.mockResolvedValueOnce(Response.json({ ok: false }, { status: 401 })),
		);
		expect(await confirmSignOut()).toBe(true);
	});
	it.each([
		{ userId: "next" },
		{ role: "security_admin" },
		{ activeOrganizationId: "next" },
		{ impersonatedBy: "another" },
	])("never reuses account data after a change %#", async (change) => {
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockResolvedValueOnce(
					Response.json({ ok: true, data: { ...initial, ...change } }),
				),
		);
		expect(await checkSession(initial)).toBe("changed");
	});
});
