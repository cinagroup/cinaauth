import { describe, expect, it } from "vitest";
import { isAllowedProxyOrigin } from "@/lib/cinaauth/proxy-origin";

describe("isAllowedProxyOrigin", () => {
	it("allows the configured admin origin", () => {
		expect(
			isAllowedProxyOrigin(
				"https://admin.auth.cinaseek.si",
				"https://admin.auth.cinaseek.si",
			),
		).toBe(true);
	});

	it("rejects missing and cross-site origins", () => {
		expect(isAllowedProxyOrigin(null, "https://admin.auth.cinaseek.si")).toBe(
			false,
		);
		expect(
			isAllowedProxyOrigin(
				"https://attacker.example",
				"https://admin.auth.cinaseek.si",
			),
		).toBe(false);
	});
});
