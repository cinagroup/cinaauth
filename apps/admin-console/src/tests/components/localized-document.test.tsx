import { readdirSync } from "node:fs";
import { sep } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InviteDialog } from "@/app/(admin)/organizations/[id]/invite-dialog";
import OrganizationsPage from "@/app/(admin)/organizations/page";
import NewUserPage from "@/app/(admin)/users/new/page";
import { AdminBrand } from "@/components/layout/admin-brand";
import { DocumentTitle } from "@/components/layout/document-title";
import { translate } from "@/lib/i18n/dictionary";
import { I18nProvider, useI18n } from "@/lib/i18n/i18n-context";

const route = vi.hoisted(() => ({ pathname: "/organizations" }));
vi.mock("next/navigation", () => ({
	usePathname: () => route.pathname,
	useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/hooks/use-admin-session", () => ({
	useAdminSession: () => ({ data: { role: "super_admin" } }),
}));
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	localStorage.clear();
	document.documentElement.lang = "en";
	route.pathname = "/organizations";
});

function Switch() {
	const { lang, setLang } = useI18n();
	return (
		<button type="button" onClick={() => setLang(lang === "zh" ? "en" : "zh")}>
			Switch
		</button>
	);
}
function shell(children?: ReactNode) {
	return (
		<I18nProvider>
			<DocumentTitle />
			<Switch />
			{children}
		</I18nProvider>
	);
}
function mount(children: ReactNode) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return render(
		shell(
			<QueryClientProvider client={client}>{children}</QueryClientProvider>,
		),
	);
}
function toggle() {
	fireEvent.click(screen.getByText("Switch"));
}

/** @see https://www.w3.org/WAI/WCAG22/Understanding/page-titled.html */
describe("localized document titles", () => {
	it.each(["zh", "en"] as const)(
		"gives each page a distinct %s title without interpolating identifiers",
		(lang) => {
			localStorage.setItem("cinaadmin.lang", lang);
			const pages = readdirSync("src/app", {
				recursive: true,
				encoding: "utf8",
			})
				.map((file) => file.split(sep).join("/"))
				.filter((p) => p.endsWith("/page.tsx"));
			const titles = new Set<string>();
			const view = render(shell());
			for (const file of pages) {
				route.pathname =
					"/" +
					file
						.replace(/^\([^)]+\)\//, "")
						.replace("/page.tsx", "")
						.replace("[id]", "private%40example.test");
				view.rerender(shell());
				const title = document.title;
				expect(document.head.querySelectorAll("title"), file).toHaveLength(1);
				expect(title, file).toMatch(
					lang === "zh"
						? /[\u4e00-\u9fff].* \| CinaSeek 管理后台$/
						: /^[A-Z].* \| CinaSeek Admin$/,
				);
				expect(title, file).not.toMatch(/private|example|\[id\]|\.title/);
				expect(titles.has(title), file).toBe(false);
				titles.add(title);
			}
		},
	);
	it("updates after navigation, locale changes and leaving a private detail route", () => {
		route.pathname = "/users/new";
		const view = render(shell());
		expect(document.title).toBe("创建用户 | CinaSeek 管理后台");
		route.pathname = "/users/person%40example.org";
		view.rerender(shell());
		expect(document.title).toBe("用户详情 | CinaSeek 管理后台");
		toggle();
		expect(document.title).toBe("User Details | CinaSeek Admin");
		route.pathname = "/organizations/private-company";
		view.rerender(shell());
		expect(document.title).toBe("Organization Details | CinaSeek Admin");
		route.pathname = "/unknown/private-company";
		view.rerender(shell());
		expect(document.title).not.toMatch(/Details|private-company/);
	});
});
/** @see https://github.com/cinagroup/cinaauth/blob/main/apps/admin-console/src/lib/i18n/i18n-context.tsx */
describe("admin language changes", () => {
	it("updates the organization headers and the create dialog without reloading", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () =>
				Response.json({
					ok: true,
					data: {
						organizations: [
							{
								id: "1",
								name: "QA",
								slug: "qa",
								membersCount: 2,
								createdAt: "2026-01-01",
							},
						],
					},
				}),
			),
		);
		mount(<OrganizationsPage />);
		await screen.findByText("QA");
		expect(
			screen.getByRole("columnheader", { name: "成员数" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("columnheader", { name: "组织标识" }),
		).toBeInTheDocument();
		toggle();
		expect(
			screen.getByRole("columnheader", { name: "Members" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("columnheader", { name: "Slug" }),
		).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "New Organization" }));
		const dialog = within(screen.getByRole("dialog"));
		expect(dialog.getByRole("button", { name: "Close" })).toBeInTheDocument();
		toggle();
		expect(dialog.getByPlaceholderText("组织标识")).toBeInTheDocument();
		fireEvent.click(dialog.getByRole("button", { name: "关闭" }));
		expect(screen.queryByRole("dialog")).toBeNull();
	});
	it("localizes the shared close control and organization role in an open invitation", () => {
		mount(<InviteDialog orgId="one" />);
		fireEvent.click(
			screen.getByRole("button", {
				name: translate("zh", "organizations.invite"),
			}),
		);
		const dialog = within(screen.getByRole("dialog"));
		expect(dialog.getByRole("button", { name: "关闭" })).toBeInTheDocument();
		expect(dialog.getByRole("combobox")).toHaveTextContent("成员");
		toggle();
		expect(dialog.getByRole("combobox")).toHaveTextContent("Member");
		expect(dialog.getByRole("button", { name: "Close" })).toBeInTheDocument();
	});
	it("localizes user role choices and the accessible product tagline", () => {
		mount(
			<>
				<AdminBrand />
				<NewUserPage />
			</>,
		);
		expect(
			screen.getByLabelText("CinaSeek Admin — 身份管理"),
		).toBeInTheDocument();
		expect(screen.getByRole("combobox")).toHaveTextContent("普通用户");
		toggle();
		expect(
			screen.getByLabelText("CinaSeek Admin — Identity operations"),
		).toBeInTheDocument();
		expect(screen.getByRole("combobox")).toHaveTextContent("User");
	});
	it.each([
		["sso.issuer", "签发方"],
		["social.authorizationUrl", "授权端点 URL"],
		["social.tokenUrl", "令牌端点 URL"],
		["social.userInfoUrl", "用户信息端点 URL"],
		["agentAuth.host", "主机"],
		["agentAuth.agent", "智能体"],
	])("translates %s", (key, expected) => {
		expect(translate("zh", key)).toBe(expected);
		expect(translate("en", key)).not.toBe(key);
	});
});
