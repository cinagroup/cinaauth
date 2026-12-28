import { verifyBridgeSecret } from "./admin-oidc-bridge";
import { createDatabase } from "./database";
import type { CloudflareBindings } from "./env";

const issuer = "https://auth.staging.cinaseek.si";
export const BUYER_HOLDS_URL = "https://cinashop-status.internal/buyer-holds";

/** An independent service credential. Keep draining when a client is stopped. */
export function hasBuyerHolds(env: CloudflareBindings) {
	// The generated binding describes the deployed origin. The same code is
	// also exercised with an isolated issuer and must reject every other URL.
	const origin: string = env.CINAAUTH_URL;
	const secret = env.CINASHOP_BUYER_HOLD_SECRET;
	return (
		origin === issuer &&
		env.CINAAUTH_CUTOVER_STATE === "live" &&
		!!secret &&
		/^[\w-]{43}$/.test(secret) &&
		!!env.CINASHOP_STATUS_SECRET &&
		env.CINASHOP_STATUS_SECRET.length >= 32 &&
		![
			env.CINAAUTH_SECRET,
			env.CINASHOP_STATUS_SECRET,
			env.CINASHOP_ALERT_SECRET,
			env.CINASHOP_STAFF_ALERT_SECRET,
			env.CINASHOP_PC_OIDC_SECRET,
			env.CINASHOP_H5_OIDC_SECRET,
			env.CINASHOP_KEFU_OIDC_SECRET,
			env.CINASHOP_ADMIN_OIDC_SECRET,
			env.CINASHOP_SUPPLIER_OIDC_SECRET,
		].includes(secret)
	);
}

type Receipt = { event: string; lease: string };
const uuid = (value: unknown) =>
	typeof value === "string" &&
	/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
		value,
	);

function receipts(value: unknown): value is Receipt[] {
	return (
		Array.isArray(value) &&
		value.length > 0 &&
		value.length <= 10 &&
		value.every(
			(item: unknown) =>
				!!item &&
				typeof item === "object" &&
				"event" in item &&
				"lease" in item &&
				uuid(item.event) &&
				uuid(item.lease),
		) &&
		new Set(value.map((item: Receipt) => item.event)).size === value.length
	);
}

/** Private binding only. Acknowledgement never removes the underlying hold. */
export async function shopBuyerHolds(
	request: Request,
	env: CloudflareBindings,
	open = createDatabase,
) {
	const reply = (status: number, body: object = {}) =>
		Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
	if (
		request.url !== BUYER_HOLDS_URL ||
		request.method !== "POST" ||
		!hasBuyerHolds(env) ||
		!(await verifyBridgeSecret(
			request.headers.get("x-cinashop-hold-secret"),
			env.CINASHOP_BUYER_HOLD_SECRET,
		))
	)
		return reply(403);
	const body = await request
		.json<{ issuer?: unknown; action?: unknown; receipts?: unknown }>()
		.catch(() => null);
	if (!body || body.issuer !== issuer) return reply(400);
	const batch = body.receipts;
	const begin = body.action === "begin-consent";
	const claim = body.action === "claim" || body.action === "claim-consent";
	const ack = body.action === "ack" || body.action === "ack-consent";
	if (!((begin || claim) && batch === undefined) && !(ack && receipts(batch)))
		return reply(400);

	const consent =
		body.action === "claim-consent" || body.action === "ack-consent";
	const table = consent ? "cinashop_buyer.withdrawal" : "cinashop_buyer.watch";

	const db = open(env);
	try {
		if (begin) {
			const result = await db.query<{ marker: string }>(
				"SELECT nextval('cinashop_buyer.consent_order')::text AS marker",
			);
			return reply(200, { issuer, marker: result.rows[0]?.marker });
		}
		if (claim) {
			const result = await db.query(
				`WITH claimed AS (
					SELECT event FROM ${table}
					WHERE held_at IS NOT NULL AND acknowledged_at IS NULL
					  AND (lease_until IS NULL OR lease_until <= now())
					ORDER BY coalesce(lease_until, held_at), event LIMIT 10 FOR UPDATE SKIP LOCKED
				)
				UPDATE ${table} w SET lease=gen_random_uuid(),
				  lease_until=now()+interval '2 minutes'
				FROM claimed WHERE claimed.event=w.event
				RETURNING w.event,w.lease,w.subject_hash AS "subjectHash"${consent ? ",w.client" : ""}`,
			);
			return reply(200, { issuer, events: result.rows });
		}
		const result = await db.query(
			`UPDATE ${table} w
			 SET acknowledged_at=clock_timestamp(), lease=NULL, lease_until=NULL
			 FROM jsonb_to_recordset($1::jsonb) AS r(event uuid, lease uuid)
			 WHERE w.event=r.event AND w.lease=r.lease AND w.lease_until>now()
			   AND w.acknowledged_at IS NULL`,
			[JSON.stringify(batch)],
		);
		return reply(200, { issuer, accepted: result.rowCount });
	} catch {
		return reply(503);
	} finally {
		await db.end().catch(() => undefined);
	}
}
