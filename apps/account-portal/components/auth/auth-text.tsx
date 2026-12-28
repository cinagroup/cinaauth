"use client";

import { useI18n } from "@/components/i18n-provider";
import type { Messages } from "@/lib/i18n";

/** Reactively translate text inside a server-rendered selection page. */
export function AuthText({ name }: { name: keyof Messages }) {
	const { messages } = useI18n();
	return messages[name];
}
