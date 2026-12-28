"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import type { Session } from "@/lib/auth";
import { authClient } from "@/lib/auth-client";

export function SelectAccountBtn({
	session,
}: {
	session: {
		user: Pick<Session["user"], "name" | "email" | "image">;
		session: Pick<Session["session"], "token">;
	};
}) {
	const { messages } = useI18n();
	return (
		<Button
			type="button"
			className="h-auto min-h-14 w-full justify-start gap-3 px-4 py-3"
			variant="outline"
			onClick={async () => {
				try {
					if (!session.session?.token) {
						toast.error(messages.selectFailed);
						return;
					}
					const { data: active, error: activeError } =
						await authClient.multiSession.setActive({
							sessionToken: session.session.token,
						});
					if (activeError || !active?.session) {
						toast.error(messages.selectFailed);
						return;
					}
					const { data, error } = await authClient.oauth2.continue({
						selected: true,
					});
					// CinaAuth's redirect plugin owns the return navigation.
					if (error || !data?.redirect || !data.url) {
						toast.error(messages.selectFailed);
					}
				} catch {
					toast.error(messages.selectFailed);
				}
			}}
		>
			<Avatar className="size-9 shrink-0">
				<AvatarImage
					src={session.user?.image || undefined}
					alt={session.user?.name}
				/>
				<AvatarFallback>{session.user?.name?.charAt(0)}</AvatarFallback>
			</Avatar>
			<div className="min-w-0 text-start">
				<p className="truncate text-sm font-medium text-ink">
					{session.user?.name}
				</p>
				<p className="truncate text-xs text-body">{session.user?.email}</p>
			</div>
		</Button>
	);
}

export function AnotherAccountBtn() {
	const { messages } = useI18n();
	const params = useSearchParams();
	return (
		<Button asChild className="h-12 w-full" variant="outline">
			<Link href={`/sign-in${params ? `?${params.toString()}` : ""}`}>
				{messages.anotherAccount}
			</Link>
		</Button>
	);
}
