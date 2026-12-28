import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import OrganizationsPage from "@/app/(admin)/organizations/page";
import ScimPage from "@/app/(admin)/settings/scim/page";
import SsoPage from "@/app/(admin)/settings/sso/page";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/hooks/use-admin-session", () => ({
	useAdminSession: () => ({ data: { role: "super_admin" } }),
}));
const org = {
	id: "one",
	name: "First",
	slug: "first",
	createdAt: "2026-08-14T00:00:00Z",
};
afterEach(() => vi.unstubAllGlobals());
function mount(page: React.ReactNode) {
	vi.stubGlobal(
		"fetch",
		vi.fn(async () =>
			Response.json({ ok: true, data: { organizations: [org] } }),
		),
	);
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>{page}</QueryClientProvider>,
	);
}
/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/src/app/(admin)/organizations/[id]/page.tsx */
it("navigates from the organization row to its own detail", async () => {
	mount(<OrganizationsPage />);
	await screen.findByText("First");
	const row = screen.getByRole("row", { name: /First/ });
	expect(row).toHaveAttribute("tabindex", "0");
	fireEvent.click(screen.getByText("First"));
	fireEvent.keyDown(row, { key: "Enter" });
	expect(push).toHaveBeenCalledTimes(2);
	expect(push).toHaveBeenCalledWith("/organizations/one");
});
/** @see https://tanstack.com/table/latest/docs/faq#pitfall-1-creating-new-columns-or-data-on-every-render */
it.each([SsoPage, ScimPage])(
	"allows keyboard selection after loading the first organization %#",
	async (Page) => {
		const scroll = HTMLElement.prototype.scrollIntoView;
		HTMLElement.prototype.scrollIntoView = vi.fn();
		try {
			mount(<Page />);
			const picker = screen.getAllByRole("combobox")[0];
			await waitFor(() => expect(picker).toBeEnabled());
			fireEvent.keyDown(picker, { key: "Enter" });
			const option = await screen.findByRole("option", { name: /First/ });
			fireEvent.keyDown(option, { key: "Enter" });
			await waitFor(() => expect(picker).toHaveTextContent("First"));
			expect(
				vi
					.mocked(fetch)
					.mock.calls.some(([url]) =>
						String(url).includes("organizationId=one"),
					),
			).toBe(true);
		} finally {
			HTMLElement.prototype.scrollIntoView = scroll;
		}
	},
);
