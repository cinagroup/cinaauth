"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { TwoFactorTotpForm } from "@/components/forms/two-factor-totp-form";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import {
	buildTwoFactorAuthPath,
	getTwoFactorSuccessPath,
} from "@/lib/two-factor-navigation";

function TotpVerificationContent() {
	const { messages } = useI18n();
	const params = useSearchParams();
	const successPath = getTwoFactorSuccessPath(params);

	return (
		<AuthShell
			variant="transaction"
			title={messages.totpTitle}
			description={messages.totpHelp}
		>
			<TwoFactorTotpForm
				onSuccess={() => {
					if (successPath) window.location.href = successPath;
				}}
			/>
			<Button asChild variant="link" size="sm" className="mt-3">
				<Link href={buildTwoFactorAuthPath("/two-factor/backup", params)}>
					{messages.useBackup}
				</Link>
			</Button>
		</AuthShell>
	);
}

export default function Page() {
	const { messages } = useI18n();
	return (
		<Suspense
			fallback={
				<div className="flex min-h-[calc(100vh-10rem)] items-center justify-center">
					<p className="text-sm text-muted-foreground" role="status">
						{messages.factorLoading}
					</p>
				</div>
			}
		>
			<TotpVerificationContent />
		</Suspense>
	);
}
