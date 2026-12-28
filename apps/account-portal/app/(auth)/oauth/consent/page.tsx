import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { homeMessages } from "@/lib/i18n";
import type { OAuthConsentSearchParams } from "@/lib/oauth-consent-scopes";
import {
	buildOAuthConsentSignInPath,
	getOfficialCinaSeekOAuthClientReturnHost,
	isOfficialCinaSeekOAuthClient,
} from "@/lib/oauth-consent-scopes";
import { getRequestLocale } from "@/lib/request-locale";
import { OAuthConsentView } from "./consent-view";

export async function generateMetadata() {
	const messages = homeMessages[await getRequestLocale()];
	return { title: messages.permissions, description: messages.review };
}

interface AuthorizePageProps {
	searchParams: Promise<OAuthConsentSearchParams>;
}

export default async function AuthorizePage({
	searchParams,
}: AuthorizePageProps) {
	const resolvedSearchParams = await searchParams;
	const scope = Array.isArray(resolvedSearchParams.scope)
		? resolvedSearchParams.scope[0]
		: resolvedSearchParams.scope;
	const clientId = Array.isArray(resolvedSearchParams.client_id)
		? resolvedSearchParams.client_id[0]
		: resolvedSearchParams.client_id;
	const requestHeaders = await headers();
	const session = await auth.api
		.getSession({
			headers: requestHeaders,
		})
		.catch(() => null);
	if (!session) {
		redirect(buildOAuthConsentSignInPath(resolvedSearchParams));
	}
	if (!clientId) notFound();

	const clientDetails = await auth.api
		.getOAuthClientPublic({
			query: {
				client_id: clientId,
			},
			headers: requestHeaders,
		})
		.catch(() => null);
	if (!clientDetails) notFound();

	const organization = session.session.activeOrganizationId
		? await auth.api.getFullOrganization({
				headers: requestHeaders,
			})
		: undefined;

	return (
		<OAuthConsentView
			clientName={clientDetails.client_name}
			isOfficialClient={isOfficialCinaSeekOAuthClient(clientId)}
			returnHost={getOfficialCinaSeekOAuthClientReturnHost(clientId)}
			user={{
				name: session.user.name,
				email: session.user.email,
				image: session.user.image,
			}}
			scope={scope}
			organizationName={organization?.name}
		/>
	);
}
