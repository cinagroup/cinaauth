"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import type { AdminSession } from "@/lib/cinaauth/types";
import { fetchAdminResponse } from "@/lib/client-api";
import { useI18n } from "@/lib/i18n/i18n-context";
import { readPendingBatch, storePendingBatch } from "@/lib/pending-batch";

type Action = "ban" | "delete";
type Target = { id: string; email: string };
type Outcome = "completed" | "failed" | "unknown";
type Item = Target & { state: Outcome };
type Operation = { operationId: string; action: Action; items: Item[] };
type Reply = {
	operationId?: string;
	results?: { userId: string; state: Outcome }[];
};

/** Read only. A negative or unavailable read cannot prove a pending write failed. */
async function reconcile(operation: Operation): Promise<Operation> {
	const items = await Promise.all(
		operation.items.map(async (item): Promise<Item> => {
			if (item.state !== "unknown") return item;
			try {
				const r = await fetchAdminResponse(
					"/api/admin/users/" + encodeURIComponent(item.id),
					{ cache: "no-store", signal: AbortSignal.timeout(8000) },
				);
				const d = (await r.json()) as {
					ok?: boolean;
					data?: {
						user?: { id: string; banned?: boolean; banExpires?: unknown };
					};
					error?: { code?: string };
				};
				const user = d?.data?.user;
				const completed =
					operation.action === "delete"
						? r.status === 404 && d?.error?.code === "CINAUTH_404"
						: r.ok &&
							d?.ok === true &&
							user?.id === item.id &&
							user.banned === true &&
							user.banExpires == null;
				if (completed) return { ...item, state: "completed" };
			} catch {
				/* Offline. Keep this item pending. */
			}
			return item;
		}),
	);
	return { ...operation, items };
}

/** Keep the receipt independent from the keyed table so refetches cannot discard it. */
export function useBatchOperation() {
	const qc = useQueryClient();
	const [operation, setOperation] = useState<Operation>();
	const [busy, setBusy] = useState(false);
	const active = useRef(false);
	const owner = qc.getQueryData<AdminSession>(["admin-session"])?.userId;
	useEffect(() => {
		if (!owner) return;
		const pending = readPendingBatch(owner);
		if (pending)
			setOperation({
				action: pending.action,
				operationId: pending.operationId,
				items: pending.ids.map((id) => ({ id, email: id, state: "unknown" })),
			});
	}, [owner]);
	const remember = (op: Operation) => {
		if (
			!owner ||
			owner !== qc.getQueryData<AdminSession>(["admin-session"])?.userId
		)
			return;
		storePendingBatch({
			owner,
			action: op.action,
			operationId: op.operationId,
			ids: op.items
				.filter((item) => item.state === "unknown")
				.map((item) => item.id),
		});
	};
	async function execute(current: Operation, targets: Target[]) {
		if (active.current) return;
		active.current = true;
		setBusy(true);
		const userIds = new Set(targets.map((item) => item.id));
		let next: Operation = {
			...current,
			items: current.items.map((item) =>
				userIds.has(item.id) ? { ...item, state: "unknown" } : item,
			),
		};
		remember(next);
		setOperation(next);
		try {
			if (userIds.size) {
				try {
					const response = await fetchAdminResponse("/api/admin/users/batch", {
						method: "POST",
						headers: { "content-type": "application/json" },
						signal: AbortSignal.timeout(30000),
						body: JSON.stringify({
							action: current.action,
							operationId: current.operationId,
							userIds: [...userIds],
						}),
					});
					const data: Reply | undefined = (
						(await response.json()) as { data?: Reply }
					)?.data;
					if (
						data?.operationId === current.operationId &&
						Array.isArray(data.results)
					) {
						const results = data.results;
						next = {
							...next,
							items: next.items.map((item) => {
								if (!userIds.has(item.id)) return item;
								const matches = results.filter((row) => row.userId === item.id);
								const state =
									matches.length === 1 ? matches[0].state : undefined;
								return state === "completed" || state === "failed"
									? { ...item, state }
									: item;
							}),
						};
					} else if ([400, 401, 403, 429].includes(response.status)) {
						next = {
							...next,
							items: next.items.map((item) =>
								userIds.has(item.id) ? { ...item, state: "failed" } : item,
							),
						};
					}
				} catch {
					/* A network failure can follow a committed operation. */
				}
			}
			const resolved = await reconcile(next);
			remember(resolved);
			setOperation(resolved);
			await qc.invalidateQueries({ queryKey: ["users"] });
		} finally {
			active.current = false;
			setBusy(false);
		}
	}
	function start(action: Action, targets: readonly Target[]) {
		return execute(
			{
				action,
				operationId: crypto.randomUUID(),
				items: targets.map((item) => ({
					id: item.id,
					email: item.email,
					state: "unknown",
				})),
			},
			[...targets],
		);
	}
	return {
		operation,
		busy,
		start,
		execute,
		dismiss: () => {
			storePendingBatch();
			setOperation(undefined);
		},
	};
}

export function BatchResults({
	batch,
	users,
}: {
	batch: ReturnType<typeof useBatchOperation>;
	users: readonly Target[];
}) {
	const { t } = useI18n();
	const { operation, busy, dismiss, execute } = batch;
	if (!operation) return null;
	const { action, operationId, items } = operation;
	const unknown = items.some((row) => row.state === "unknown");
	const failed = items.filter((row) => row.state === "failed");
	const visible = failed.filter((target) =>
		users.some((u) => u.id === target.id && u.email === target.email),
	);
	return (
		<section
			role="status"
			className="my-3 space-y-2 rounded-md border border-hairline bg-canvas p-4 text-sm"
		>
			<div className="font-medium">
				{t(action === "ban" ? "batch.ban.title" : "batch.delete.title")} ·{" "}
				{t("batch.operation")} <code className="break-all">{operationId}</code>
			</div>
			{unknown && (
				<p className="text-body">
					{t(busy ? "batch.checking" : "batch.verifyHint")}
				</p>
			)}
			<ul className="max-h-48 space-y-1 overflow-auto">
				{items.map((row) => (
					<li
						key={row.id}
						className="flex flex-wrap justify-between gap-2 break-all"
					>
						<span>{row.email}</span>
						<strong
							className={row.state === "failed" ? "text-error" : "text-ink"}
						>
							{t(`batch.${row.state}`)}
						</strong>
					</li>
				))}
			</ul>
			<div className="flex flex-wrap gap-2">
				{unknown && (
					<Button
						size="sm"
						disabled={busy}
						onClick={() => void execute(operation, [])}
					>
						{t("batch.recheck")}
					</Button>
				)}
				{visible.length > 0 && (
					<ConfirmDialog
						key={JSON.stringify([operationId, visible.map((u) => u.id)])}
						trigger={
							<Button variant="secondary" size="sm" disabled={busy}>
								{t("batch.retry", { count: visible.length })}
							</Button>
						}
						title={t(
							action === "ban" ? "batch.ban.title" : "batch.delete.title",
						)}
						description={t(
							action === "ban" ? "batch.ban.confirm" : "batch.delete.confirm",
							{ count: visible.length },
						)}
						danger
						confirmationText={
							action === "delete" ? "DELETE " + visible.length : undefined
						}
						confirmationLabel={t("common.typeToConfirm", {
							value: "DELETE " + visible.length,
						})}
						onConfirm={() => execute(operation, visible)}
					>
						<ul className="max-h-[30dvh] overflow-auto">
							{visible.map((row) => (
								<li className="break-all" key={row.id}>
									{row.email}
									<br />
									{row.id}
								</li>
							))}
						</ul>
					</ConfirmDialog>
				)}
				{failed.length > visible.length && <span>{t("batch.hidden")}</span>}
				<Button size="sm" variant="ghost" disabled={busy} onClick={dismiss}>
					{t("batch.dismiss")}
				</Button>
			</div>
		</section>
	);
}
