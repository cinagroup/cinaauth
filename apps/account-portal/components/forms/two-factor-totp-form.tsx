"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import {
	Field,
	FieldError,
	FieldGroup,
	FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { classifyTwoFactorVerificationData } from "@/lib/two-factor-verification";

const totpSchema = z.object({ code: z.string().regex(/^\d{6}$/) });

type TotpFormValues = z.infer<typeof totpSchema>;

interface TwoFactorTotpFormProps {
	onSuccess?: () => void;
	onError?: (error: string) => void;
}

export function TwoFactorTotpForm({
	onSuccess,
	onError,
}: TwoFactorTotpFormProps) {
	const { messages } = useI18n();
	const [loading, startTransition] = useTransition();
	const [isVerified, setIsVerified] = useState(false);

	const form = useForm<TotpFormValues>({
		resolver: zodResolver(totpSchema),
		defaultValues: {
			code: "",
		},
	});

	const onSubmit = (data: TotpFormValues) => {
		startTransition(async () => {
			try {
				const res = await authClient.twoFactor.verifyTotp({
					code: data.code,
				});
				const outcome = classifyTwoFactorVerificationData(res.data);
				if (outcome === "session") {
					setIsVerified(true);
					onSuccess?.();
					return;
				}
				if (outcome === "redirect") return;
			} catch {
				// Keep provider errors private. Show a localized challenge failure.
			}
			onError?.(messages.factorFailed);
			form.setError("code", { type: "verification" });
		});
	};

	if (isVerified) {
		return (
			<div className="flex flex-col items-center justify-center space-y-2 py-4">
				<CheckCircle2 className="w-12 h-12 text-green-500" />
				<p className="text-lg font-semibold">{messages.factorSuccess}</p>
			</div>
		);
	}

	return (
		<form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
			<FieldGroup>
				<Controller
					name="code"
					control={form.control}
					render={({ field, fieldState }) => (
						<Field data-invalid={fieldState.invalid}>
							<FieldLabel htmlFor="totp-code">{messages.totpLabel}</FieldLabel>
							<Input
								{...field}
								id="totp-code"
								type="text"
								inputMode="numeric"
								maxLength={6}
								placeholder={messages.totpInput}
								aria-invalid={fieldState.invalid}
								autoComplete="one-time-code"
							/>
							{fieldState.invalid && (
								<FieldError
									errors={[
										{
											message:
												fieldState.error?.type === "verification"
													? messages.factorFailed
													: messages.totpInput,
										},
									]}
								/>
							)}
						</Field>
					)}
				/>
			</FieldGroup>
			<Button type="submit" className="w-full" disabled={loading}>
				{loading ? (
					<Loader2 size={16} className="animate-spin" />
				) : (
					messages.verifyFactor
				)}
			</Button>
		</form>
	);
}
