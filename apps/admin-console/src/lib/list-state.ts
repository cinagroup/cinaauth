import type { FilterState } from "@/components/data-table/filter-bar";

type ListState = {
	owner: string;
	filter: FilterState;
	offset: number;
	scroll?: number;
};
export type AuditState = {
	owner: string;
	category: string;
	result: string;
	dateRange: string;
	search: string;
	offset: number;
};
function read<T>(key: string) {
	try {
		return JSON.parse(sessionStorage.getItem(key) ?? "null") as T | null;
	} catch {
		return null;
	}
}
export function readUserList(owner?: string) {
	const v = read<ListState>("admin:users");
	if (
		!owner ||
		v?.owner !== owner ||
		!Number.isSafeInteger(v.offset) ||
		v.offset < 0 ||
		v.offset % 20 ||
		!v.filter ||
		!["email", "name", "wallet"].includes(v.filter.searchField ?? "email") ||
		typeof (v.filter.searchValue ?? "") !== "string"
	)
		return;
	return {
		filter: {
			searchField: v.filter.searchField,
			searchValue: v.filter.searchValue,
		},
		offset: v.offset,
		scroll: typeof v.scroll === "number" ? v.scroll : 0,
	};
}
export function readAuditList(owner: string | undefined, categories: string[]) {
	const v = read<AuditState>("admin:audit");
	if (
		!owner ||
		v?.owner !== owner ||
		!["all", ...categories].includes(v.category) ||
		!["all", "success", "failure"].includes(v.result) ||
		!["all", "1", "7", "30"].includes(v.dateRange) ||
		typeof v.search !== "string" ||
		!Number.isSafeInteger(v.offset) ||
		v.offset < 0 ||
		v.offset % 100
	)
		return;
	return v;
}
/** Keep filters local to this tab. Never persist selected targets. */
export function storeList(value: ListState | AuditState) {
	if (!value.owner) return;
	try {
		sessionStorage.setItem(
			"filter" in value ? "admin:users" : "admin:audit",
			JSON.stringify(value),
		);
	} catch {}
}
export function clearLists() {
	try {
		sessionStorage.removeItem("admin:audit");
		sessionStorage.removeItem("admin:users");
	} catch {}
}
