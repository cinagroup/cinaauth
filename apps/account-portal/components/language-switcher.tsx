"use client";

import { useI18n } from "@/components/i18n-provider";
import { cn } from "@/lib/utils";

export function LanguageSwitcher({ className }: { className?: string }) {
	const { locale, messages, setLocale } = useI18n();
	const options = [
		["zh-CN", "简", messages.switchToChinese],
		["zh-TW", "繁", messages.switchToTraditional],
		["en", "EN", messages.switchToEnglish],
	] as const;

	return (
		<div
			role="group"
			aria-label={messages.languageControl}
			className={cn(
				"flex h-11 shrink-0 items-center rounded-full border border-hairline bg-canvas p-1 shadow-l1",
				className,
			)}
		>
			{options.map(([code, short, label]) => (
				<button
					type="button"
					key={code}
					lang={code}
					aria-label={label}
					title={label}
					aria-pressed={locale === code}
					onClick={() => setLocale(code)}
					className={cn(
						"flex h-9 min-w-9 items-center justify-center rounded-full px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
						locale === code
							? "bg-ink text-canvas"
							: "text-body hover:bg-canvas-soft-2 hover:text-ink",
					)}
				>
					{short}
				</button>
			))}
		</div>
	);
}
