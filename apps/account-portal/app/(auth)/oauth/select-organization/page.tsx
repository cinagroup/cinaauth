import { headers } from "next/headers";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { AuthText } from "@/components/auth/auth-text";
import { Button } from "@/components/ui/button";
import { auth } from "@/lib/auth";
import { homeMessages } from "@/lib/i18n";
import { getRequestLocale } from "@/lib/request-locale";
import { GoBackBtn, SelectOrganizationBtn } from "./org-buttons";

export async function generateMetadata() {
	const messages = homeMessages[await getRequestLocale()];
	return {
		title: messages.chooseOrganization,
		description: messages.chooseOrganizationHelp,
	};
}

export default async function SelectOrganizationPage() {
	const organizations = await auth.api.listOrganizations({
		headers: await headers(),
	});
	return (
		<AuthShell
			variant="transaction"
			title={<AuthText name="chooseOrganization" />}
			description={<AuthText name="chooseOrganizationHelp" />}
		>
			{organizations.length ? (
				<div className="space-y-3">
					{organizations.map((organization, index) => (
						<SelectOrganizationBtn
							key={organization.id ?? index}
							organization={organization}
						/>
					))}
				</div>
			) : (
				<div className="space-y-4">
					<p className="rounded-md border border-hairline bg-canvas-soft p-4 text-sm leading-6 text-body">
						<AuthText name="noOrganizations" />
					</p>
					<div className="grid gap-3 sm:grid-cols-2">
						<Button asChild size="lg" className="w-full">
							<Link href="/dashboard">
								<AuthText name="createOrganization" />
							</Link>
						</Button>
						<GoBackBtn />
					</div>
				</div>
			)}
		</AuthShell>
	);
}
