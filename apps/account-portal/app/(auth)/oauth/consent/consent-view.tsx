"use client";

import {
	BadgeCheck,
	Building,
	Clock3,
	Fingerprint,
	Mail,
	ShieldCheck,
	User,
} from "lucide-react";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { useI18n } from "@/components/i18n-provider";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { withName } from "@/lib/i18n";
import {
	getOAuthClientMonogram,
	resolveOAuthConsentScopes,
} from "@/lib/oauth-consent-scopes";
import { ConsentBtns } from "./consent-buttons";

function ConsentScopeIcon({ scope }: { scope: string }) {
	switch (scope) {
		case "openid":
			return <Fingerprint aria-hidden="true" className="h-5 w-5" />;
		case "profile":
			return <User aria-hidden="true" className="h-5 w-5" />;
		case "email":
			return <Mail aria-hidden="true" className="h-5 w-5" />;
		case "offline_access":
			return <Clock3 aria-hidden="true" className="h-5 w-5" />;
		case "read:organization":
			return <Building aria-hidden="true" className="h-5 w-5" />;
		default:
			return <ShieldCheck aria-hidden="true" className="h-5 w-5" />;
	}
}

export function OAuthConsentView({
	clientName,
	isOfficialClient,
	returnHost,
	user,
	scope,
	organizationName,
}: {
	clientName: string;
	isOfficialClient: boolean;
	returnHost?: string;
	user: {
		name: string;
		email: string;
		image?: string | null;
	};
	scope?: string;
	organizationName?: string;
}) {
	const { locale, messages } = useI18n();
	const requestedScopes = resolveOAuthConsentScopes(scope, locale);
	return (
		<AuthShell
			variant="transaction"
			title={withName(messages.authorize, clientName)}
			description={
				returnHost ? withName(messages.reviewHost, returnHost) : messages.review
			}
			footer={
				<p>
					{messages.viewPolicies}{" "}
					<Link
						href="https://www.cinagroup.com/terms"
						className="text-link underline underline-offset-4 hover:text-link-deep"
						target="_blank"
						rel="noopener noreferrer"
					>
						{messages.termsOfService}
					</Link>{" "}
					{messages.and}{" "}
					<Link
						href="https://www.cinagroup.com/privacy"
						className="text-link underline underline-offset-4 hover:text-link-deep"
						target="_blank"
						rel="noopener noreferrer"
					>
						{messages.privacyPolicy}
					</Link>
				</p>
			}
		>
			<div className="space-y-4">
				<section
					aria-label={messages.requestingApp}
					className="flex items-center gap-3 rounded-md border border-hairline bg-canvas-soft p-3"
				>
					<span
						aria-hidden
						className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground shadow-inset-hairline"
					>
						{getOAuthClientMonogram(clientName)}
					</span>
					<div className="min-w-0 flex-1">
						<p className="truncate font-medium text-ink">{clientName}</p>
						{isOfficialClient ? (
							<p className="mt-1 flex items-center gap-1.5 text-sm text-body">
								<BadgeCheck size={16} aria-hidden className="text-link" />
								{messages.officialApp}
							</p>
						) : (
							<p className="mt-1 text-sm text-body">{messages.oauthApp}</p>
						)}
					</div>
				</section>

				<section
					aria-label={messages.grantingAccount}
					className="flex items-center gap-3 rounded-md border border-hairline p-3"
				>
					<Avatar className="size-9 shrink-0">
						<AvatarImage
							src={user.image || undefined}
							alt=""
							className="object-cover"
						/>
						<AvatarFallback>
							{user.name.charAt(0) || user.email.charAt(0)}
						</AvatarFallback>
					</Avatar>
					<div className="min-w-0 break-words">
						<p className="text-xs font-medium uppercase tracking-wide text-mute">
							{messages.signedInAs}
						</p>
						<p className="truncate font-medium text-ink">{user.name}</p>
						<p className="truncate text-sm text-body">{user.email}</p>
					</div>
				</section>

				<section aria-labelledby="requested-access-title">
					<h2
						id="requested-access-title"
						className="text-base font-semibold text-ink"
					>
						{messages.permissions}
					</h2>
					<ul className="mt-2 space-y-2.5">
						{requestedScopes.map((requestedScope) => {
							const description =
								requestedScope.scope === "read:organization" && organizationName
									? withName(messages.readOrganization, organizationName)
									: requestedScope.description;

							return (
								<li
									key={requestedScope.scope}
									className="flex items-start gap-2.5 text-sm text-body"
								>
									<span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-canvas-soft text-ink">
										<ConsentScopeIcon scope={requestedScope.scope} />
									</span>
									<div className="min-w-0 break-words">
										<p className="font-medium text-ink">
											{requestedScope.label}
										</p>
										<p>
											{description ??
												withName(
													messages.extraPermission,
													requestedScope.scope,
												)}
										</p>
									</div>
								</li>
							);
						})}
					</ul>
				</section>

				<ConsentBtns clientName={clientName} />
			</div>
		</AuthShell>
	);
}
