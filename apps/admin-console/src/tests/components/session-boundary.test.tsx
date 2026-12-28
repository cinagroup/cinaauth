import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	SessionBoundary,
	useSignOut,
} from "@/components/providers/session-boundary";

function SensitivePage() {
	const signOut = useSignOut();
	return (
		<div>
			Private user list
			<button type="button" onClick={signOut}>
				Sign out
			</button>
		</div>
	);
}
const actor = { role: "super_admin", userId: "current" };
function mount() {
	const client = new QueryClient();
	client.setQueryData(["admin-session"], actor);
	return render(
		<QueryClientProvider client={client}>
			<SessionBoundary>
				<SensitivePage />
			</SessionBoundary>
		</QueryClientProvider>,
	);
}
afterEach(() => vi.unstubAllGlobals());
/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/src/app/api/auth/sign-out/route.ts */
describe("session protection across navigation", () => {
	it("removes sensitive content and keeps retry visible after an unconfirmed logout", async () => {
		const request = vi
			.fn()
			.mockResolvedValueOnce(Response.json({ ok: false }, { status: 502 }))
			.mockResolvedValueOnce(Response.json({ ok: true, data: actor }))
			.mockRejectedValue(new Error("offline"));
		vi.stubGlobal("fetch", request);
		mount();
		fireEvent.click(screen.getByText("Sign out"));
		expect(screen.queryByText("Private user list")).toBeNull();
		fireEvent.click(await screen.findByText("重新登出"));
		expect(await screen.findByText("重新登出")).toBeVisible();
		expect(screen.queryByText("Private user list")).toBeNull();
		expect(
			request.mock.calls.filter(([url]) => url === "/api/auth/sign-out"),
		).toHaveLength(2);
	});
	it("covers a cached page and checks the authoritative session before displaying it", async () => {
		let finish: (r: Response) => void = () => {};
		vi.stubGlobal(
			"fetch",
			vi.fn(
				() =>
					new Promise<Response>((resolve) => {
						finish = resolve;
					}),
			),
		);
		mount();
		fireEvent(window, new PageTransitionEvent("pagehide", { persisted: true }));
		expect(document.documentElement.dataset.checkSession).toBe("true");
		fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
		expect(document.documentElement.dataset.checkSession).toBe("true");
		await act(async () => finish(Response.json({ ok: true, data: actor })));
		await waitFor(() =>
			expect(document.documentElement.dataset.checkSession).toBeUndefined(),
		);
		expect(screen.getByText("Private user list")).toBeVisible();
	});
});
