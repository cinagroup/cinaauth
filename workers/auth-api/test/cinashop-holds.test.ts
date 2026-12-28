import { describe, expect, it, vi } from "vitest";
import { BUYER_HOLDS_URL, shopBuyerHolds } from "../src/cinashop-holds";
import { SHOP_STATUS_URL, shopStatus } from "../src/cinashop-oidc";
import { makeOriginEnv } from "./origin-test-env";

const issuer = "https://auth.staging.cinaseek.si";
const secret = "h".repeat(43);
const status = "s".repeat(43);
const env = makeOriginEnv({
	CINAAUTH_URL: issuer,
	CINAAUTH_CUTOVER_STATE: "live",
	CINASHOP_STATUS_SECRET: status,
	CINASHOP_BUYER_HOLD_SECRET: secret,
	CINASHOP_PC_OIDC_SECRET: "cina_cs_" + "p".repeat(40),
});
const open = vi.fn((): never => {
	throw Error("unexpected database access");
});
const invoke = (
	body = {},
	key = secret,
	bindings = env,
	url = BUYER_HOLDS_URL,
) =>
	shopBuyerHolds(
		new Request(url, {
			method: "POST",
			headers: { "x-cinashop-hold-secret": key },
			body: JSON.stringify({ issuer, action: "claim", ...body }),
		}),
		bindings,
		open,
	);

describe("CinaShop buyer holds", () => {
	it("refuses public URLs, disabled bindings and credential reuse before opening a database", async () => {
		expect((await invoke({}, status)).status).toBe(403);
		expect(
			(await invoke({}, secret, env, issuer + "/buyer-holds")).status,
		).toBe(403);
		for (const change of [
			{ CINAAUTH_URL: "https://auth.cinaseek.si" },
			{ CINAAUTH_CUTOVER_STATE: "maintenance" as const },
			{ CINASHOP_BUYER_HOLD_SECRET: undefined },
			{ CINASHOP_STATUS_SECRET: secret },
			{ CINASHOP_ALERT_SECRET: secret },
			{ CINASHOP_STAFF_ALERT_SECRET: secret },
			{ CINAAUTH_SECRET: secret },
		])
			expect((await invoke({}, secret, { ...env, ...change })).status).toBe(
				403,
			);
		expect(open).not.toHaveBeenCalled();
	});

	it("rejects wrong issuers, malformed acknowledgements and duplicate events", async () => {
		const receipt = { event: crypto.randomUUID(), lease: crypto.randomUUID() };
		for (const body of [
			{ issuer: "https://auth.cinaseek.si" },
			{ action: "release" },
			{ receipts: [receipt] },
			{ action: "ack", receipts: [] },
			{ action: "claim-consent", receipts: [receipt] },
			{ action: "begin-consent", receipts: [receipt] },
			{ action: "ack-consent", receipts: [receipt, receipt] },
			{ action: "ack-consent", receipts: [{ ...receipt, lease: "stale" }] },
			{ action: "ack", receipts: [{ ...receipt, lease: "expired" }] },
			{ action: "ack", receipts: [receipt, receipt] },
			{ action: "ack", receipts: Array(11).fill(receipt) },
		])
			expect((await invoke(body)).status).toBe(400);
		expect(open).not.toHaveBeenCalled();
	});

	it("requires a consent-aware buyer before returning an active status", async () => {
		const result = await shopStatus(
			new Request(SHOP_STATUS_URL, {
				method: "POST",
				headers: { "x-cinashop-secret": status },
				body: JSON.stringify({
					clientId: "cinashop-pc",
					sid: "session",
					sub: "buyer",
					buyerHolds: true,
				}),
			}),
			env,
			open,
		);
		expect(result.status).toBe(503);
		expect(open).not.toHaveBeenCalled();
	});

	it("refuses a buyer status check when only one side requires holds", async () => {
		for (const buyerHolds of [false, true]) {
			const result = await shopStatus(
				new Request(SHOP_STATUS_URL, {
					method: "POST",
					headers: { "x-cinashop-secret": status },
					body: JSON.stringify({
						clientId: "cinashop-pc",
						sid: "session",
						sub: "buyer",
						buyerHolds,
					}),
				}),
				{ ...env, CINASHOP_BUYER_HOLD_SECRET: buyerHolds ? undefined : secret },
				open,
			);
			expect(result.status).toBe(503);
			expect(result.headers.get("Cache-Control")).toBe("no-store");
		}
		expect(open).not.toHaveBeenCalled();
	});
});
