"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { withName } from "@/lib/i18n";

export function ConsentBtns({ clientName }: { clientName: string }) {
	const { messages } = useI18n();
	const [pendingAction, setPendingAction] = useState<
		"authorize" | "cancel" | null
	>(null);

	const submitConsent = async (accept: boolean) => {
		setPendingAction(accept ? "authorize" : "cancel");
		try {
			const response = await authClient.oauth2.consent(
				{ accept },
				{ throw: true },
			);
			// CinaAuth's redirect plugin has already started the navigation.
			// Assigning location again can cancel the first, single-use callback.
			if (response.redirect && response.url) return;
			throw new Error("The authorization server did not return a redirect.");
		} catch {
			toast.error(accept ? messages.authorizationError : messages.cancelError);
		} finally {
			setPendingAction(null);
		}
	};

	return (
		<div className="grid grid-cols-2 gap-3" aria-busy={pendingAction !== null}>
			<Button
				type="button"
				className="w-full"
				size="lg"
				aria-label={withName(messages.allowClient, clientName)}
				disabled={pendingAction !== null}
				onClick={() => submitConsent(true)}
			>
				{pendingAction === "authorize" ? (
					<>
						<Loader2 size={16} aria-hidden className="animate-spin" />
						{messages.allowing}
					</>
				) : (
					<>
						<span className="sm:hidden">{messages.allow}</span>
						<span className="hidden sm:inline">{messages.allowContinue}</span>
					</>
				)}
			</Button>
			<Button
				type="button"
				className="w-full"
				size="lg"
				variant="outline"
				aria-label={withName(messages.cancelClient, clientName)}
				disabled={pendingAction !== null}
				onClick={() => submitConsent(false)}
			>
				{pendingAction === "cancel" ? (
					<>
						<Loader2 size={16} aria-hidden className="animate-spin" />
						{messages.returning}
					</>
				) : (
					<>
						<span className="sm:hidden">{messages.cancelAccess}</span>
						<span className="hidden sm:inline">{messages.cancelReturn}</span>
					</>
				)}
			</Button>
		</div>
	);
}
