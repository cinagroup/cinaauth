import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Audit from "@/app/(admin)/audit/page";
import { OverviewTab } from "@/app/(admin)/users/[id]/tabs/overview";
import { UserActions } from "@/app/(admin)/users/[id]/user-actions";
import NewUser from "@/app/(admin)/users/new/page";
import Users from "@/app/(admin)/users/page";

const session = vi.hoisted(() => ({
	userId: "operator",
	role: "security_admin",
}));
vi.mock("@/hooks/use-admin-session", () => ({
	useAdminSession: () => ({ data: session }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
function wrap(children: React.ReactNode) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	client.setQueryData(["admin-session"], { ...session });
	return render(
		<QueryClientProvider client={client}>{children}</QueryClientProvider>,
	);
}
afterEach(() => {
	vi.unstubAllGlobals();
	sessionStorage.clear();
});
/** @see https://github.com/cinagroup/cinaauth/blob/main/packages/auth-web-contract/src/admin-control.ts */
describe("administrator controls", () => {
	it.each(["security_admin", "super_admin", "security_admin,super_admin"])(
		"restricts editing and account creation for %s",
		async (role) => {
			session.role = role;
			const edit = role.includes("super_admin");
			const create = wrap(<NewUser />);
			expect(!!create.container.querySelector("form")).toBe(edit);
			create.unmount();
			const overview = wrap(
				<OverviewTab
					user={{
						id: "target",
						email: "a@example.org",
						name: "Example",
						role: "user",
						createdAt: 0,
						banned: false,
						banReason: null,
						banExpires: null,
						twoFactorEnabled: false,
						emailVerified: false,
						image: null,
					}}
				/>,
			);
			expect(!!overview.container.querySelector("form")).toBe(edit);
		},
	);
	it.each([Users, Audit])(
		"does not expose unauthorized downloads on page %#",
		async (Page) => {
			session.role = "security_admin";
			vi.stubGlobal(
				"fetch",
				vi.fn(async () =>
					Response.json({ ok: true, data: { total: 0, users: [], rows: [] } }),
				),
			);
			wrap(<Page />);
			await waitFor(() => expect(fetch).toHaveBeenCalled());
			expect(screen.queryByRole("button", { name: /导出/ })).toBeNull();
		},
	);
	it("clears dismissed passwords and explains missing digits", async () => {
		session.role = "super_admin";
		wrap(<UserActions userId="test" role="user" banned={false} />);
		const open = () =>
			fireEvent.click(screen.getByRole("button", { name: "重置密码" }));
		open();
		const field = () =>
			document.querySelector("#new-password") as HTMLInputElement;
		fireEvent.change(field(), { target: { value: "abcdefghijk" } });
		expect(within(screen.getByRole("dialog")).getByText(/数字/)).toBeVisible();
		fireEvent.click(screen.getByRole("button", { name: "取消" }));
		open();
		expect(field().value).toBe("");
	});
	it("makes a page-only audit lookup explicit and keeps export scope visible", async () => {
		session.role = "super_admin";
		vi.stubGlobal(
			"fetch",
			vi.fn(async () =>
				Response.json({
					ok: true,
					data: {
						total: 101,
						rows: [{ id: "r1", action: "none", timestamp: "2026-12-01" }],
					},
				}),
			),
		);
		wrap(<Audit />);
		fireEvent.change(screen.getByRole("textbox"), {
			target: { value: "outside" },
		});
		expect(await screen.findByText(/本页.*导出/)).toBeVisible();
		expect(await screen.findByText(/本页没有匹配记录/)).toBeVisible();
	});
});

/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/src/app/api/admin/users/[id]/reset-password/route.ts */
it("discards a password draft when switching the target account", () => {
	session.role = "super_admin";
	const client = new QueryClient();
	const view = (id: string) => (
		<QueryClientProvider client={client}>
			<UserActions userId={id} role="user" banned={false} />
		</QueryClientProvider>
	);
	const result = render(view("first"));
	const open = () =>
		fireEvent.click(screen.getByRole("button", { name: "重置密码" }));
	open();
	const field = () =>
		document.querySelector("#new-password") as HTMLInputElement;
	fireEvent.change(field(), { target: { value: "testdraft123" } });
	expect(field().value.length).toBeGreaterThan(0);
	result.rerender(view("second"));
	expect(screen.queryByRole("dialog")).toBeNull();
	open();
	expect(field().value).toBe("");
});
/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/src/lib/client-api.ts */
it("prevents duplicate downloads and distinguishes a rate limit from a permission denial", async () => {
	session.role = "super_admin";
	let release: (res: Response) => void = () => {};
	const mock = vi.fn(async (input: RequestInfo | URL) =>
		String(input).includes("/export?")
			? new Promise<Response>((resolve) => {
					release = resolve;
				})
			: Response.json({ ok: true, data: { total: 0, users: [] } }),
	);
	vi.stubGlobal("fetch", mock);
	wrap(<Users />);
	const button = screen.getByRole("button", { name: "导出 CSV" });
	fireEvent.click(button);
	expect(button).toBeDisabled();
	fireEvent.click(button);
	expect(
		mock.mock.calls.filter(([url]) => String(url).includes("/export?")),
	).toHaveLength(1);
	release(
		Response.json(
			{ message: "hidden" },
			{ status: 429, headers: { "retry-after": "13" } },
		),
	);
	expect(await screen.findByRole("alert")).toHaveTextContent("13 秒");
	expect(button).toBeEnabled();
});

/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/src/lib/recent-auth-guard.ts */
it("distinguishes an export step-up from a permission failure", async () => {
	session.role = "super_admin";
	const client = await import("@/lib/client-api");
	const spy = vi
		.spyOn(client, "downloadAdminCsv")
		.mockImplementation(async (_url, _file, failed) => {
			failed?.(403, undefined, true);
			return false;
		});
	vi.stubGlobal(
		"fetch",
		vi.fn(async () =>
			Response.json({ ok: true, data: { total: 0, users: [] } }),
		),
	);
	try {
		wrap(<Users />);
		fireEvent.click(screen.getByRole("button", { name: "导出 CSV" }));
		expect(await screen.findByRole("alert")).toHaveTextContent("重新验证");
	} finally {
		spy.mockRestore();
	}
});
