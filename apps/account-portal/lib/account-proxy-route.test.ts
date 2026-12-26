import { expect, it, vi } from "vitest";
import { POST } from "../app/api/auth/[...all]/route";
import { forwardAuthRequest } from "./auth";

vi.mock("@/lib/auth", async () => ({
	createAuthProxyResponse: (await import("./auth-api")).createAuthProxyResponse,
	forwardAuthRequest: vi.fn(),
}));

/**
 * @see https://github.com/cinagroup/cinaauth/blob/main/workers/auth-api/DEPLOYMENT.md#production-domain-migration
 */
it("returns each sign-in cookie through the new Accounts route", async () => {
	const cookies = [
		"cinaauth.session_token=signed; Path=/; HttpOnly; Secure; SameSite=Lax",
		"cinaauth.session_data=cached; Path=/; HttpOnly; Secure; SameSite=Lax",
	];
	const upstream = new Response("{}");
	for (const cookie of cookies) upstream.headers.append("set-cookie", cookie);
	vi.mocked(forwardAuthRequest).mockResolvedValueOnce(upstream);
	const request = new Request(
		"https://accounts.auth.cinaseek.si/api/auth/sign-in/email",
		{ method: "POST" },
	);
	const response = await POST(request);
	expect(forwardAuthRequest).toHaveBeenCalledWith(request);
	expect(response.headers.getSetCookie()).toEqual(cookies);
	expect(response.headers.get("cache-control")).toBe("no-store");
});
