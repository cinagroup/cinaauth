"use client";

import Image from "next/image";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n/i18n-context";

const ADMIN_PRODUCT_NAME = "CinaSeek Admin";

export function AdminBrand({
	compact = false,
	className,
	labelClassName,
	priority = false,
}: {
	compact?: boolean;
	className?: string;
	labelClassName?: string;
	priority?: boolean;
}) {
	const { t } = useI18n();
	const tagline = t("app.tagline");
	return (
		<div
			aria-label={`${ADMIN_PRODUCT_NAME} — ${tagline}`}
			className={cn("flex min-w-0 items-center gap-2", className)}
		>
			<span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border border-hairline bg-canvas">
				<Image
					src="/logo.png"
					alt=""
					width={28}
					height={28}
					priority={priority}
					className="h-full w-full object-cover"
				/>
			</span>
			{compact ? null : (
				<span
					className={cn("flex min-w-0 flex-col leading-tight", labelClassName)}
				>
					<span className="truncate text-[14px] font-semibold text-ink">
						{ADMIN_PRODUCT_NAME}
					</span>
					<span className="truncate text-[11px] leading-3 text-mute">
						{tagline}
					</span>
				</span>
			)}
		</div>
	);
}
