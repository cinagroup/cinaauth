"use client";

import { useI18n } from "@/components/i18n-provider";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
	const { messages } = useI18n();
	return (
		<div
			className="flex flex-col items-center justify-center min-h-[calc(100vh-10rem)]"
			aria-busy="true"
			aria-label={messages.loadingSignIn}
		>
			<Skeleton className="w-87.5 h-50" />
		</div>
	);
}
