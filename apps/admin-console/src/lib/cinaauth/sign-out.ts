import type { AdminSession } from "./types";

/** A failed request is not evidence that a session was revoked. */
export async function checkSession(previous?: AdminSession) {
	try {
		const response = await fetch("/api/admin/session", {
			cache: "no-store",
			redirect: "error",
			signal: AbortSignal.timeout(6000),
		});
		if (response.status === 401) return "expired";
		if (!response.ok) return "unavailable";
		const { ok, data } = (await response.json()) as {
			ok?: boolean;
			data?: AdminSession;
		};
		if (!ok || !data?.userId) return "unavailable";
		if (
			!previous ||
			previous.userId !== data.userId ||
			previous.role !== data.role ||
			previous.impersonatedBy !== data.impersonatedBy ||
			previous.activeOrganizationId !== data.activeOrganizationId
		)
			return "changed";
		return "same";
	} catch {
		return "unavailable";
	}
}

/** Confirm the upstream sign-out or verify that the browser no longer has a session. */
export async function confirmSignOut() {
	try {
		const response = await fetch("/api/auth/sign-out", {
			method: "POST",
			cache: "no-store",
			redirect: "error",
			signal: AbortSignal.timeout(8000),
		});
		if (
			response.ok &&
			((await response.json()) as { success?: boolean })?.success === true
		)
			return true;
	} catch {
		// The server may have revoked the session before connectivity was lost.
	}
	return (await checkSession()) === "expired";
}
