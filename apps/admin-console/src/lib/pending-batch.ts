const key = "cinaadmin:pending-batch";

type PendingBatch = {
	owner: string;
	operationId: string;
	action: "ban" | "delete";
	ids: string[];
};

/** Store only the identifiers needed for read-only reconciliation in this tab. */
export function storePendingBatch(batch?: PendingBatch) {
	try {
		if (!batch?.ids.length) sessionStorage.removeItem(key);
		else sessionStorage.setItem(key, JSON.stringify(batch));
	} catch {
		/* Storage may be unavailable. In-memory status still works. */
	}
}

/** Stored IDs are never a source of write targets or retry permissions. */
export function readPendingBatch(owner: string) {
	try {
		const value = JSON.parse(
			sessionStorage.getItem(key) ?? "null",
		) as PendingBatch | null;
		if (
			!owner ||
			value?.owner !== owner ||
			!["ban", "delete"].includes(value.action) ||
			typeof value.operationId !== "string" ||
			!/^[a-f0-9-]{36}$/i.test(value.operationId) ||
			!Array.isArray(value.ids) ||
			!value.ids.length ||
			value.ids.length > 100 ||
			!value.ids.every(
				(id) => typeof id === "string" && /^[a-zA-Z0-9_-]{1,256}$/.test(id),
			)
		)
			return;
		return value;
	} catch {
		return;
	}
}
