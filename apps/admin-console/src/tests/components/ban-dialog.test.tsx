import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { BanDialog } from "@/app/(admin)/users/[id]/ban-dialog";
import { fetchAdminResponse } from "@/lib/client-api";

vi.mock("@/lib/client-api", () => ({ fetchAdminResponse: vi.fn() }));

/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/src/app/api/admin/users/[id]/ban/route.ts */
describe("single-account ban duration", () => {
	const scroll = HTMLElement.prototype.scrollIntoView;
	beforeAll(() => {
		HTMLElement.prototype.scrollIntoView = vi.fn();
	});
	afterAll(() => {
		HTMLElement.prototype.scrollIntoView = scroll;
	});
	it.each([
		["7 天", "7d"],
		["30 天", "30d"],
		["永久", "permanent"],
	])(
		"sends %s as an explicit choice and resets on reopen",
		async (label, duration) => {
			vi.mocked(fetchAdminResponse)
				.mockReset()
				.mockResolvedValue(Response.json({ ok: true }));
			render(
				<QueryClientProvider client={new QueryClient()}>
					<BanDialog userId="target" />
				</QueryClientProvider>,
			);
			const open = screen.getByRole("button", { name: "封禁" });
			fireEvent.click(open);
			const dialog = within(screen.getByRole("dialog"));
			const select = dialog.getByRole("combobox", { name: "封禁时长" });
			expect(select).toHaveTextContent("7 天");
			if (duration !== "7d") {
				fireEvent.keyDown(select, { key: "Enter" });
				const option = await screen.findByRole("option", { name: label });
				fireEvent.keyDown(option, { key: "Enter" });
				await waitFor(() => expect(select).toHaveTextContent(label));
			}
			fireEvent.change(dialog.getByRole("textbox"), {
				target: { value: "review" },
			});
			fireEvent.click(dialog.getByRole("button", { name: "封禁" }));
			await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
			expect(fetchAdminResponse).toHaveBeenCalledTimes(1);
			const [path, options] = vi.mocked(fetchAdminResponse).mock.calls[0]!;
			expect(path).toBe("/api/admin/users/target/ban");
			expect(JSON.parse(String(options?.body))).toEqual({
				duration,
				banReason: "review",
			});
			fireEvent.click(open);
			expect(screen.getByRole("combobox")).toHaveTextContent("7 天");
			expect(screen.getByRole("textbox")).toHaveValue("");
		},
	);
});
