"use client";

import { hasAdminControlPermission } from "@cinaauth/auth-web-contract";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef, RowSelectionState } from "@tanstack/react-table";
import {
	getCoreRowModel,
	getFilteredRowModel,
	useReactTable,
} from "@tanstack/react-table";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ExportButton } from "@/components/admin-feedback";
import { BatchActionBar } from "@/components/data-table/batch-action-bar";
import {
	BatchResults,
	useBatchOperation,
} from "@/components/data-table/batch-results";
import { DataTable } from "@/components/data-table/data-table";
import type { FilterState } from "@/components/data-table/filter-bar";
import { FilterBar } from "@/components/data-table/filter-bar";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Pagination } from "@/components/ui/pagination";
import { useAdminSession } from "@/hooks/use-admin-session";
import type { UserDTO } from "@/lib/cinaauth/dto";
import { fetchAdminJson } from "@/lib/client-api";
import { useI18n } from "@/lib/i18n/i18n-context";
import { userRoleLabel } from "@/lib/i18n/role-labels";
import { readUserList, storeList } from "@/lib/list-state";

const PAGE_SIZE = 20;
const EMPTY_USERS: UserDTO[] = [];

export default function UsersPage() {
	const { t } = useI18n();
	const { data: session } = useAdminSession();
	const owner = session?.userId;
	const [ready, setReady] = useState(false);
	const scroll = useRef(0);
	const [filter, setFilter] = useState<FilterState>({});
	const [offset, setOffset] = useState(0);
	const batch = useBatchOperation();
	const [editing, setEditing] = useState(false);

	useEffect(() => {
		const saved = readUserList(owner);
		setFilter(saved?.filter ?? {});
		setOffset(saved?.offset ?? 0);
		scroll.current = saved?.scroll ?? 0;
		setReady(true);
	}, [owner]);
	const { data, isPending, isError, error, refetch } = useQuery({
		enabled: ready,
		queryKey: ["users", filter, offset],
		queryFn: async () => {
			const params = new URLSearchParams({
				limit: String(PAGE_SIZE),
				offset: String(offset),
				...(filter.searchField ? { searchField: filter.searchField } : {}),
				...(filter.searchValue ? { searchValue: filter.searchValue } : {}),
			});
			return fetchAdminJson<{
				ok: boolean;
				data?: {
					users: UserDTO[];
					total: number;
				};
			}>(`/api/admin/users?${params}`);
		},
	});

	const users =
		editing || isError ? EMPTY_USERS : (data?.data?.users ?? EMPTY_USERS);
	const total = data?.data?.total ?? 0;

	useEffect(() => {
		if (!ready || !owner) return;
		if (data?.data && offset > 0 && offset >= total) {
			setOffset(Math.max(0, Math.floor((total - 1) / PAGE_SIZE) * PAGE_SIZE));
			return;
		}
		const main = document.querySelector("main");
		if (!main) return;
		const save = () =>
			storeList({ owner, filter, offset, scroll: main.scrollTop });
		if (!isPending && !editing && scroll.current) {
			main.scrollTop = scroll.current;
			scroll.current = 0;
		}
		if (!isPending && !editing) save();
		main.addEventListener("scroll", save);
		return () => main.removeEventListener("scroll", save);
	}, [data, ready, owner, filter, offset, total, isPending, editing]);
	const exportHref = `/api/admin/export?kind=users&${new URLSearchParams(
		filter.searchValue
			? {
					searchField: filter.searchField ?? "email",
					searchValue: filter.searchValue,
				}
			: {},
	)}`;

	return (
		<div>
			<PageHeader title={t("users.title")}>
				<ExportButton
					href={exportHref}
					kind="users"
					disabled={!ready || editing}
				/>
				{hasAdminControlPermission(session?.role, "identity.user.create") && (
					<Button asChild variant="primary" size="sm">
						<Link href="/users/new">
							<Plus size={15} />
							{t("users.create")}
						</Link>
					</Button>
				)}
			</PageHeader>
			<FilterBar
				initial={filter}
				fields={[
					{ label: t("users.col.email"), value: "email" },
					{ label: t("users.col.name"), value: "name" },
					{ label: t("users.col.wallet"), value: "wallet" },
				]}
				searchLabel={t("common.search")}
				onEdit={() => setEditing(true)}
				onChange={(f) => {
					setEditing(false);
					setFilter(f);
					setOffset(0);
				}}
			/>
			<BatchResults batch={batch} users={users} />
			{/* A changed result set must unmount the old selection and any open confirmation. */}
			<UserResults
				batch={batch}
				key={JSON.stringify([
					offset,
					users.map(({ id, email }) => [id, email]),
				])}
				users={users}
				loading={editing || isPending}
				error={!editing && isError}
				failure={error}
				onRetry={() => void refetch()}
			>
				{!editing && !isError && total > 0 && (
					<Pagination
						offset={offset}
						pageSize={PAGE_SIZE}
						total={total}
						onPrev={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
						onNext={() => setOffset(offset + PAGE_SIZE)}
					/>
				)}
			</UserResults>
		</div>
	);
}

function UserResults({
	batch,
	users,
	loading,
	error,
	failure,
	onRetry,
	children,
}: {
	users: UserDTO[];
	batch: ReturnType<typeof useBatchOperation>;
	loading: boolean;
	error: boolean;
	failure: unknown;
	onRetry: () => void;
	children: React.ReactNode;
}) {
	const { t } = useI18n();
	const router = useRouter();
	const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
	const columns = useMemo<ColumnDef<UserDTO>[]>(
		() => [
			{
				id: "select",
				header: ({ table }) => (
					<Checkbox
						disabled={!table.getRowModel().rows.length}
						checked={
							table.getIsAllPageRowsSelected() ||
							(table.getIsSomePageRowsSelected() && "indeterminate")
						}
						onCheckedChange={(value) =>
							table.toggleAllPageRowsSelected(!!value)
						}
						aria-label={t("table.selectAll")}
					/>
				),
				cell: ({ row }) => (
					<Checkbox
						checked={row.getIsSelected()}
						onCheckedChange={(value) => row.toggleSelected(!!value)}
						onClick={(e) => e.stopPropagation()}
						aria-label={t("table.selectRow")}
					/>
				),
				enableSorting: false,
				enableHiding: false,
			},
			{
				accessorKey: "email",
				header: t("users.col.email"),
				cell: ({ row }) => (
					<span className="font-medium text-ink">{row.original.email}</span>
				),
			},
			{ accessorKey: "name", header: t("users.col.name") },
			{
				accessorKey: "role",
				header: t("users.col.role"),
				cell: ({ row }) => userRoleLabel(row.original.role, t),
			},
			{
				header: t("users.col.status"),
				cell: ({ row }) =>
					row.original.banned ? (
						<Badge variant="danger">{t("users.status.banned")}</Badge>
					) : (
						<Badge variant="success">{t("users.status.active")}</Badge>
					),
			},
			{
				accessorKey: "createdAt",
				header: t("users.col.createdAt"),
				cell: ({ row }) =>
					new Date(row.original.createdAt).toLocaleDateString(),
			},
		],
		[t],
	);

	const table = useReactTable({
		data: users,
		columns,
		getCoreRowModel: getCoreRowModel(),
		getFilteredRowModel: getFilteredRowModel(),
		enableRowSelection: !loading && !error && users.length > 0,
		onRowSelectionChange: setRowSelection,
		state: { rowSelection },
		getRowId: (row) => row.id,
	});

	const selectedUsers = table
		.getSelectedRowModel()
		.rows.map((row) => row.original);
	return (
		<>
			<DataTable
				table={table}
				emptyLabel={t("users.empty")}
				isLoading={loading}
				isError={error}
				error={failure}
				onRetry={onRetry}
				onRowClick={(user) => router.push(`/users/${user.id}`)}
			/>
			{children}
			<BatchActionBar
				onRun={batch.start}
				loading={
					batch.busy ||
					!!batch.operation?.items.some((item) => item.state !== "completed")
				}
				selectedUsers={selectedUsers}
				onClear={() => setRowSelection({})}
			/>
		</>
	);
}
