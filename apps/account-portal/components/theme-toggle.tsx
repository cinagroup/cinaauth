"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { useI18n } from "@/components/i18n-provider";

export function ThemeToggle({ label }: { label?: string }) {
	const { messages } = useI18n();
	const { setTheme, theme } = useTheme();
	const [mounted, setMounted] = useState(false);
	useEffect(() => setMounted(true), []);
	const selected = mounted ? (theme ?? "light") : "light";
	const Icon =
		selected === "system" ? Monitor : selected === "dark" ? Moon : Sun;
	const title = label ?? messages.themeToggle;

	return (
		<label
			className="relative flex size-11 shrink-0 items-center justify-center rounded-full border border-hairline bg-canvas text-ink shadow-l1 hover:bg-canvas-soft-2 focus-within:ring-2 focus-within:ring-ring"
			title={title}
		>
			<Icon aria-hidden size={18} />
			<select
				className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
				aria-label={title}
				value={selected}
				onChange={(event) => {
					const value = event.target.value;
					setTheme(value);
					// The script-free logout form uses the same portal preference.
					document.cookie = `cinaseek-accounts-theme=${value}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
				}}
			>
				<option value="light">{messages.themeLight}</option>
				<option value="dark">{messages.themeDark}</option>
				<option value="system">{messages.themeSystem}</option>
			</select>
		</label>
	);
}
