import { headers } from "next/headers";
import { AuthShell } from "@/components/auth/auth-shell";
import { AuthText } from "@/components/auth/auth-text";
import { auth } from "@/lib/auth";
import { homeMessages } from "@/lib/i18n";
import { getRequestLocale } from "@/lib/request-locale";
import { AnotherAccountBtn, SelectAccountBtn } from "./account-button";

export async function generateMetadata() {
	const messages = homeMessages[await getRequestLocale()];
	return {
		title: messages.chooseAccount,
		description: messages.chooseAccountHelp,
	};
}

export default async function SelectAccountPage() {
	const sessions = await auth.api.listDeviceSessions({
		headers: await headers(),
	});
	return (
		<AuthShell
			variant="transaction"
			title={<AuthText name="chooseAccount" />}
			description={<AuthText name="chooseAccountHelp" />}
		>
			<div className="space-y-3">
				{sessions.length ? (
					sessions.map((session, index) => (
						<SelectAccountBtn
							key={session.session.id ?? index}
							session={{
								user: {
									name: session.user.name,
									email: session.user.email,
									image: session.user.image,
								},
								session: { token: session.session.token },
							}}
						/>
					))
				) : (
					<p className="rounded-md border border-hairline bg-canvas-soft p-4 text-sm text-body">
						<AuthText name="noAccounts" />
					</p>
				)}
				<AnotherAccountBtn />
			</div>
		</AuthShell>
	);
}
