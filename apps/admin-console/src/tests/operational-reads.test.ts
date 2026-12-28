import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as alerts } from "@/app/api/admin/audit/alerts/route";
import { GET as download } from "@/app/api/admin/export/route";
import { GET as organizations } from "@/app/api/admin/organizations/route";

const fetcher = vi.hoisted(() => vi.fn());
vi.mock("@/lib/cinaauth/fetcher", () => ({ fetchAuthRequest: fetcher }));
vi.mock("@/lib/cinaauth/session", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/cinaauth/session")>()),
	resolveAdminSession: async () => ({ userId: "actor", role: "super_admin" }),
}));
vi.mock("@/lib/recent-auth-guard", () => ({
	requireRecentAdminAuthentication: vi.fn(),
}));
const req = (path: string) =>
	new NextRequest("https://admin.test/api/admin/" + path);
beforeEach(() => fetcher.mockReset());
/** @see https://github.com/cinagroup/cinaauth/blob/main/packages/cinaauth/src/plugins/audit-log/routes.ts */
describe("operational reads with actual HTTP bodies", () => {
	const org = {
		id: "o",
		name: "One",
		slug: "one",
		createdAt: "2026-01-01T00:00:00.000Z",
	};
	it.each([{ rows: [] }, { rows: [org] }])(
		"normalizes array and envelope forms %#",
		async ({ rows }) => {
			for (const data of [rows, { organizations: rows }]) {
				fetcher.mockResolvedValueOnce(Response.json(data));
				expect(
					await (await organizations(req("organizations"))).json(),
				).toEqual({ ok: true, data: { organizations: rows } });
			}
		},
	);
	it.each([{ organizations: null }, [{}], { other: [] }])(
		"rejects malformed organization responses %#",
		async (data) => {
			fetcher.mockResolvedValueOnce(Response.json(data));
			expect((await organizations(req("organizations"))).status).toBe(502);
		},
	);
	it.each([
		{ flagged: [] },
		{
			flagged: [
				{ actor: "a", failures: 5 },
				{ actor: "b", failures: 7 },
			],
		},
	])("keeps the authoritative threshold results %#", async ({ flagged }) => {
		const data = { flagged, windowHours: 24, failThreshold: 5 };
		fetcher.mockResolvedValueOnce(Response.json(data));
		expect(await (await alerts(req("audit/alerts"))).json()).toEqual({
			ok: true,
			data,
		});
	});
	it.each([
		{},
		{ flagged: [{ actor: "x", failures: "7" }] },
		{ flagged: null },
	])("rejects broken alert contracts %#", async (data) => {
		fetcher.mockResolvedValueOnce(Response.json(data));
		expect((await alerts(req("audit/alerts"))).status).toBe(502);
	});
	it("reads actual CSV text, preserves multiline fields and masks both IP families", async () => {
		fetcher.mockResolvedValueOnce(
			new Response(
				'id,actorIp,metadata\r\n1,1.2.3.4,"a, ""b""\nc"\n2,::1,test\n3,2001:db8::9,end',
				{ headers: { "content-type": "text/csv; charset=utf-8" } },
			),
		);
		const res = await download(req("export?kind=audit&category=auth"));
		expect(res.status).toBe(200);
		expect(res.headers.get("cache-control")).toContain("no-store");
		expect(await res.text()).toBe(
			'id,actorIp,metadata\n1,1.2.x.x,"a, ""b""\nc"\n2,::x,test\n3,2001:db8::x,end',
		);
	});
	it("accepts header-only CSV", async () => {
		fetcher.mockResolvedValueOnce(
			new Response("id,actorIp", { headers: { "Content-Type": "text/csv" } }),
		);
		expect(await (await download(req("export?kind=audit"))).text()).toBe(
			"id,actorIp",
		);
	});
	it.each([
		["text/html", "<html/>"],
		["text/csv", "bad request"],
		["application/json", '"id,actorIp"'],
		["text/csv", 'id,actorIp\n1,"bad'],
	])("rejects invalid downloads %#", async (type, text) => {
		fetcher.mockResolvedValueOnce(
			new Response(text, { headers: { "Content-Type": type } }),
		);
		const res = await download(req("export?kind=audit"));
		expect(res.status).toBe(502);
		expect(res.headers.has("content-disposition")).toBe(false);
	});
});

/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/src/app/api/admin/export/route.ts */
it("carries only the reviewed delay through a rate-limited BFF export", async () => {
	fetcher.mockResolvedValueOnce(
		Response.json(
			{ message: "internal" },
			{ status: 429, headers: { "retry-after": "27" } },
		),
	);
	const res = await download(req("export?kind=audit"));
	expect(res.status).toBe(429);
	expect(res.headers.get("retry-after")).toBe("27");
	expect(await res.text()).not.toContain("internal");
});
