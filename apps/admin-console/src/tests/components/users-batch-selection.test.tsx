import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import UsersPage from "@/app/(admin)/users/page";
import { fetchAdminJson, fetchAdminResponse } from "@/lib/client-api";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/hooks/use-admin-session", () => ({
	useAdminSession: () => ({ data: { role: "super_admin" } }),
}));
vi.mock("@/lib/client-api", () => ({
	fetchAdminJson: vi.fn(),
	fetchAdminResponse: vi.fn(),
}));

function page(id: string, total = 21) {
	return {
		ok: true,
		data: {
			users: [{ id, email: id + "@example.org", role: "user", createdAt: 0 }],
			total,
		},
	};
}

async function selectFirst() {
	const qc = new QueryClient({
		defaultOptions: { queries: { retry: false, staleTime: Infinity } },
	});
	render(
		<QueryClientProvider client={qc}>
			<UsersPage />
		</QueryClientProvider>,
	);
	await screen.findByText("first@example.org");
	fireEvent.click(screen.getByRole("checkbox", { name: "选择该行" }));
	expect(screen.getByText("已选择 1 项")).toBeVisible();
	return qc;
}

/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/src/app/api/admin/users/batch/route.ts */
describe("batch selection stays on the visible page", () => {
	beforeEach(() => {
		vi.resetAllMocks();
		vi.mocked(fetchAdminJson).mockResolvedValue(page("first"));
		vi.mocked(fetchAdminResponse).mockImplementation(async (_, opts) => {
			const { operationId } = JSON.parse(String(opts?.body));
			return Response.json({
				ok: true,
				data: {
					operationId,
					results: [{ userId: "second", state: "completed" }],
				},
			});
		});
	});
	it.each(["封禁", "删除"])(
		"discards stale rows during debounce and a slow request before %s",
		async (action) => {
			await selectFirst();
			let release: () => void = () => {};
			vi.mocked(fetchAdminJson).mockImplementation(
				() =>
					new Promise((resolve) => {
						release = () => resolve(page("second", 1));
					}),
			);
			fireEvent.change(screen.getByRole("textbox"), {
				target: { value: "second" },
			});
			expect(screen.queryByText("已选择 1 项")).toBeNull();
			expect(screen.queryByRole("button", { name: action })).toBeNull();
			await waitFor(() =>
				expect(fetchAdminJson).toHaveBeenCalledWith(
					expect.stringContaining("searchValue=second"),
				),
			);
			expect(screen.queryByText("first@example.org")).toBeNull();
			await act(async () => release());
			await screen.findByText("second@example.org");
			fireEvent.click(screen.getByRole("checkbox", { name: "选择该行" }));
			fireEvent.click(screen.getByRole("button", { name: action }));
			const dialog = within(screen.getByRole("dialog"));
			expect(dialog.getByText("second@example.org")).toBeVisible();
			expect(dialog.queryByText("first@example.org")).toBeNull();
			if (action === "删除")
				fireEvent.change(dialog.getByRole("textbox"), {
					target: { value: "DELETE 1" },
				});
			fireEvent.click(dialog.getByRole("button", { name: "确认" }));
			await waitFor(() => expect(fetchAdminResponse).toHaveBeenCalledTimes(1));
			const [path, options] = vi.mocked(fetchAdminResponse).mock.calls[0]!;
			expect(path).toBe("/api/admin/users/batch");
			expect(JSON.parse(String(options?.body))).toEqual({
				action: action === "删除" ? "delete" : "ban",
				userIds: ["second"],
				operationId: expect.stringMatching(/^[a-f0-9-]{36}$/),
			});
			await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		},
	);
	it("does not restore a selection after paging forward and back", async () => {
		await selectFirst();
		vi.mocked(fetchAdminJson).mockResolvedValue(page("second"));
		fireEvent.click(screen.getByRole("button", { name: "下一页" }));
		await screen.findByText("second@example.org");
		expect(screen.queryByText("已选择 1 项")).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "上一页" }));
		await screen.findByText("first@example.org");
		expect(
			screen.getByRole("checkbox", { name: "选择该行" }),
		).not.toBeChecked();
	});
	it("cannot act on a hidden selection when there are no results", async () => {
		await selectFirst();
		vi.mocked(fetchAdminJson).mockResolvedValue({
			ok: true,
			data: { users: [], total: 0 },
		});
		fireEvent.change(screen.getByRole("textbox"), {
			target: { value: "none" },
		});
		await screen.findByText("暂无用户");
		expect(screen.queryByRole("button", { name: "删除" })).toBeNull();
		expect(screen.queryByRole("button", { name: "封禁" })).toBeNull();
	});
	it("closes an old confirmation if a refetch replaces the selected account", async () => {
		const qc = await selectFirst();
		fireEvent.click(screen.getByRole("button", { name: "删除" }));
		expect(screen.getByRole("dialog")).toBeVisible();
		act(() => {
			qc.setQueriesData({ queryKey: ["users"] }, () => page("replacement"));
		});
		await screen.findByText("replacement@example.org");
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(fetchAdminResponse).not.toHaveBeenCalled();
	});
});

/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/src/app/api/admin/users/batch/route.ts */
it("does not offer a second mutation after the response was lost and the ban is already effective", async () => {
	vi.mocked(fetchAdminJson).mockReset().mockResolvedValue(page("first"));
	vi.mocked(fetchAdminResponse)
		.mockReset()
		.mockRejectedValueOnce(new TypeError("offline"))
		.mockResolvedValueOnce(
			Response.json({
				ok: true,
				data: { user: { id: "first", banned: true } },
			}),
		);
	await selectFirst();
	fireEvent.click(screen.getByRole("button", { name: "封禁" }));
	fireEvent.click(
		within(screen.getByRole("dialog")).getByRole("button", { name: "确认" }),
	);
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	await waitFor(() =>
		expect(fetchAdminResponse).toHaveBeenCalledWith(
			"/api/admin/users/first",
			expect.objectContaining({ cache: "no-store" }),
		),
	);
	expect(
		vi
			.mocked(fetchAdminResponse)
			.mock.calls.filter(([, opts]) => opts?.method === "POST"),
	).toHaveLength(1);
	expect(screen.getByText("已完成")).toBeVisible();
});

/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/src/app/api/admin/users/batch/route.ts */
it("restores interrupted items as read-only status checks without trusting browser storage for writes", async () => {
	const op = crypto.randomUUID();
	sessionStorage.setItem(
		"cinaadmin:pending-batch",
		JSON.stringify({
			owner: "operator",
			operationId: op,
			action: "ban",
			ids: ["first"],
		}),
	);
	vi.mocked(fetchAdminJson).mockReset().mockResolvedValue(page("first"));
	vi.mocked(fetchAdminResponse)
		.mockReset()
		.mockResolvedValue(
			Response.json({
				ok: true,
				data: { user: { id: "first", banned: true } },
			}),
		);
	const client = new QueryClient();
	client.setQueryData(["admin-session"], { userId: "operator" });
	render(
		<QueryClientProvider client={client}>
			<UsersPage />
		</QueryClientProvider>,
	);
	fireEvent.click(await screen.findByRole("button", { name: "重新核对状态" }));
	expect(await screen.findByText("已完成")).toBeVisible();
	expect(fetchAdminResponse).toHaveBeenCalledTimes(1);
	expect(fetchAdminResponse).toHaveBeenCalledWith(
		"/api/admin/users/first",
		expect.objectContaining({ cache: "no-store" }),
	);
	expect(sessionStorage.getItem("cinaadmin:pending-batch")).toBeNull();
});

/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/src/app/api/admin/users/batch/route.ts */
it("confirms only visible failed targets and reuses the operation ID", async () => {
	const users = [
		{ id: "one", email: "one@example.org" },
		{ id: "two", email: "two@example.org" },
	].map((u) => ({ ...u, role: "user", createdAt: 0 }));
	vi.mocked(fetchAdminJson)
		.mockReset()
		.mockResolvedValue({ ok: true, data: { users, total: 2 } });
	const sent: { operationId: string; userIds: string[] }[] = [];
	vi.mocked(fetchAdminResponse)
		.mockReset()
		.mockImplementation(async (_, options) => {
			const body = JSON.parse(String(options?.body)) as {
				operationId: string;
				userIds: string[];
			};
			sent.push(body);
			const results = body.userIds.map((userId) => ({
				userId,
				state: sent.length === 1 && userId === "two" ? "failed" : "completed",
			}));
			return Response.json({
				ok: sent.length === 2,
				data: { operationId: body.operationId, results },
			});
		});
	render(
		<QueryClientProvider client={new QueryClient()}>
			<UsersPage />
		</QueryClientProvider>,
	);
	await screen.findByText("two@example.org");
	for (const { email } of users) {
		const row = screen.getByRole("row", { name: new RegExp(email) });
		fireEvent.click(within(row).getByRole("checkbox", { name: "选择该行" }));
	}
	expect(screen.getByText("已选择 2 项")).toBeVisible();
	fireEvent.click(screen.getByRole("button", { name: "封禁" }));
	fireEvent.click(
		within(screen.getByRole("dialog")).getByRole("button", { name: "确认" }),
	);
	fireEvent.click(
		await screen.findByRole("button", { name: /重试当前页失败项/ }),
	);
	const confirm = within(screen.getByRole("dialog"));
	expect(confirm.getAllByRole("listitem")).toHaveLength(1);
	expect(confirm.getByText(/two@example.org/)).toBeVisible();
	fireEvent.click(confirm.getByRole("button", { name: "确认" }));
	await waitFor(() => expect(screen.getAllByText("已完成")).toHaveLength(2));
	expect(sent).toHaveLength(2);
	expect(sent[1].operationId).toBe(sent[0].operationId);
	expect(sent[1].userIds).toEqual(["two"]);
});
