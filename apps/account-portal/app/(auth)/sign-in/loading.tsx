"use client";

import { useI18n } from "@/components/i18n-provider";
export default function SignInLoading() {
	const { messages } = useI18n();
	return (
		<div className="flex min-h-screen items-center justify-center">
			<div className="text-center">
				<div className="h-8 w-8 animate-spin rounded-full border-4 border-hairline border-t-ink mx-auto"></div>
				<p className="mt-4 text-body" role="status">
					{messages.loadingSignIn}
				</p>
			</div>
		</div>
	);
}
