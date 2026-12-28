"use client";
import { hasAdminControlPermission } from "@cinaauth/auth-web-contract";
import { Download } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAdminSession } from "@/hooks/use-admin-session";
import { downloadAdminCsv } from "@/lib/client-api";
import { useI18n } from "@/lib/i18n/i18n-context";

export function RequestFeedback({
	status,
	fallback = "error.generic.message",
	seconds,
}: {
	status: number;
	fallback?: string;
	seconds?: number;
}) {
	const { t } = useI18n();
	if (status === 401)
		return (
			<a
				href={
					"/login?callbackURL=" + encodeURIComponent(window.location.pathname)
				}
				className="underline"
			>
				{t("request.login")}
			</a>
		);
	return (
		<span>
			{t(
				status === 403
					? "request.forbidden"
					: status === 429
						? "request.limited"
						: status === 413
							? "request.limit"
							: status === 0
								? "login.networkError"
								: fallback,
				{ seconds: seconds ?? 60 },
			)}
		</span>
	);
}

export function ExportButton({
	href,
	kind,
	disabled,
}: {
	href: string;
	kind: "users" | "audit";
	disabled?: boolean;
}) {
	const { data: session } = useAdminSession();
	const { t } = useI18n();
	const [pending, setPending] = useState(false);
	const [failure, setFailure] = useState<{
		stepUp?: boolean;
		status: number;
		seconds?: number;
	}>();
	if (!hasAdminControlPermission(session?.role, "security.audit.export"))
		return null;
	const run = async () => {
		if (pending) return;
		setPending(true);
		setFailure(undefined);
		try {
			await downloadAdminCsv(href, kind + ".csv", (status, seconds, stepUp) =>
				setFailure({ status, seconds, stepUp }),
			);
		} catch {
			setFailure({ status: 0 });
		} finally {
			setPending(false);
		}
	};
	return (
		<div className="flex flex-col gap-1 items-start">
			<Button
				variant="secondary"
				size="sm"
				onClick={run}
				disabled={disabled || pending}
				aria-busy={pending}
			>
				<Download size={15} />
				{t(
					pending
						? "export.pending"
						: kind === "audit"
							? "audit.export"
							: "common.export",
				)}
			</Button>
			{failure && (
				<div role="alert" className="text-xs max-w-xs text-error">
					{failure.stepUp ? (
						t("export.stepUp")
					) : failure.status === 413 ? (
						t(kind === "audit" ? "export.auditLimit" : "export.userLimit")
					) : (
						<RequestFeedback {...failure} fallback="toast.exportFailed" />
					)}
				</div>
			)}
		</div>
	);
}
