import type { StandardResponse } from "@/lib/cinaauth/types";

type AdminUpstreamStatusOptions = {
	allowNotFound?: boolean;
};

/**
 * Preserve only authentication and reviewed business statuses that the browser must act on.
 * Other upstream failures stay hidden behind the Admin BFF's 502 boundary.
 */
export function adminUpstreamResponseStatus<T>(
	response: StandardResponse<T>,
	options: AdminUpstreamStatusOptions = {},
): number {
	if (response.ok) return 200;
	const status = response.error?.status;
	if (
		status === 400 &&
		response.error?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
	)
		return 400;
	if (status === 413 && response.error?.code === "EXPORT_LIMIT_EXCEEDED")
		return 413;
	if (status === 429 || status === 401 || status === 403) return status;
	if (status === 404 && options.allowNotFound === true) return status;
	return 502;
}

/** Only pass a validated retry interval to the browser, never arbitrary upstream headers. */
export function adminResponseHeaders(result: StandardResponse<unknown>) {
	const headers = new Headers({ "cache-control": "no-store" });
	const error = result.error;
	if (
		error?.status === 429 &&
		"retryAfter" in error &&
		typeof error.retryAfter === "number" &&
		Number.isSafeInteger(error.retryAfter) &&
		error.retryAfter > 0
	)
		headers.set("retry-after", String(error.retryAfter));
	return headers;
}
