import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { maskAuditIp } from "@/lib/audit-ip";
import { instanceInfo } from "@/lib/instance";
import { readUserList } from "@/lib/list-state";

/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/src/app/api/admin/export/route.ts */
describe("admin display boundaries", () => {
	it.each([
		["192.0.2.3", "192.0.x.x"],
		["2001:db8::abc", "2001:db8::x"],
		["2001:db8:1:2:3:4:5:6", "2001:db8::x"],
		["::ffff:192.0.2.3", "::x"],
		["::1", "::x"],
		["bad:address", "x"],
		["999.2.3.4", "x"],
		["", ""],
	])("masks %s", (input, expected) =>
		expect(maskAuditIp(input)).toBe(expected),
	);
	it.each(["local", "staging", "production", "unknown"])(
		"uses only a configured environment %s",
		(env) => {
			expect(
				instanceInfo(
					env === "unknown" ? undefined : env,
					"qa",
					"https://admin.example.org",
				).environment,
			).toBe(env);
		},
	);
	it("does not restore filters for another operator or invalid page", () => {
		sessionStorage.setItem(
			"admin:users",
			JSON.stringify({
				owner: "test",
				filter: { searchValue: "secret" },
				offset: 20,
			}),
		);
		expect(readUserList("test")?.offset).toBe(20);
		expect(readUserList("other")).toBeUndefined();
		sessionStorage.setItem(
			"admin:users",
			JSON.stringify({ owner: "test", filter: {}, offset: -1 }),
		);
		expect(readUserList("test")).toBeUndefined();
	});
});

/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/.env.example */
it("identifies the production console in navigation and confirmations", () => {
	const { name, vars } = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
	expect(
		instanceInfo(
			vars.CINAADMIN_ENVIRONMENT,
			vars.CINAADMIN_INSTANCE,
			vars.CINAADMIN_ORIGIN,
		),
	).toEqual({
		environment: "production",
		name,
		host: "admin.auth.cinaseek.si",
	});
});
