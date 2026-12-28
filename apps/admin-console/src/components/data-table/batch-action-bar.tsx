"use client";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { RoleGuard } from "@/components/role-guard";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/i18n-context";

/**
 * Floating action bar shown when table rows are selected.
 * Supports batch ban and batch delete for the users page.
 */
export function BatchActionBar({
	selectedUsers,
	onRun,
	loading,
	onClear,
}: {
	selectedUsers: readonly { id: string; email: string }[];
	onClear: () => void;
	loading: boolean;
	onRun: (
		action: "ban" | "delete",
		targets: readonly { id: string; email: string }[],
	) => Promise<void>;
}) {
	const { t } = useI18n();

	if (selectedUsers.length === 0) return null;
	const selectedIds = selectedUsers.map((user) => user.id);
	const targets = (
		<ul
			className="max-h-[30dvh] space-y-2 overflow-y-auto rounded-md border border-hairline p-3 text-sm"
			aria-label={t("batch.selected", { count: selectedIds.length })}
			tabIndex={0}
		>
			{selectedUsers.map(({ id, email }) => (
				<li key={id} className="break-all">
					{email}
					<span className="block font-mono text-xs text-mute">{id}</span>
				</li>
			))}
		</ul>
	);

	const runBatch = async (action: "ban" | "delete") => {
		const pending = onRun(action, selectedUsers);
		onClear();
		await pending;
	};

	return (
		<div className="sticky bottom-4 z-20 flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-hairline bg-canvas px-3 py-2.5 shadow-modal sm:gap-3 sm:px-4">
			<span className="text-sm font-medium text-ink">
				{t("batch.selected", { count: selectedIds.length })}
			</span>
			<div className="hidden h-4 w-px bg-hairline sm:block" />
			<RoleGuard allow={["super_admin", "security_admin"]}>
				<ConfirmDialog
					key={JSON.stringify(selectedIds)}
					trigger={
						<Button variant="secondary" size="sm" disabled={loading}>
							{t("userDetail.actions.ban")}
						</Button>
					}
					title={t("batch.ban.title")}
					description={t("batch.ban.confirm", { count: selectedIds.length })}
					onConfirm={() => runBatch("ban")}
				>
					{targets}
				</ConfirmDialog>
			</RoleGuard>
			<RoleGuard allow={["super_admin"]}>
				<ConfirmDialog
					key={JSON.stringify(selectedIds)}
					trigger={
						<Button variant="danger" size="sm" disabled={loading}>
							{t("common.delete")}
						</Button>
					}
					title={t("batch.delete.title")}
					description={t("batch.delete.confirm", { count: selectedIds.length })}
					danger
					confirmationText={`DELETE ${selectedIds.length}`}
					confirmationLabel={t("common.typeToConfirm", {
						value: `DELETE ${selectedIds.length}`,
					})}
					onConfirm={() => runBatch("delete")}
				>
					{targets}
				</ConfirmDialog>
			</RoleGuard>
			<Button variant="ghost" size="sm" onClick={onClear}>
				{t("common.cancel")}
			</Button>
		</div>
	);
}
