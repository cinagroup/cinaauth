import { apiKey } from "@cinaauth/api-key";
import { cimd } from "@cinaauth/cimd";
import { electron } from "@cinaauth/electron";
import { expo } from "@cinaauth/expo";
import { i18n } from "@cinaauth/i18n";
import { mcp } from "@cinaauth/mcp";
import { oauthProvider } from "@cinaauth/oauth-provider";
import { passkey } from "@cinaauth/passkey";
import { scim } from "@cinaauth/scim";
import { sso } from "@cinaauth/sso";
import { stripe } from "@cinaauth/stripe";
import { CinaAuth } from "cinaauth";
import { Stripe } from "stripe";

export const auth = CinaAuth({
	plugins: [
		apiKey(),
		electron(),
		expo(),
		i18n({
			translations: {
				en: { USER_NOT_FOUND: "User not found" },
			},
		}),
		mcp({
			resource: "https://example.com/mcp",
			loginPage: "/login",
			consentPage: "/consent",
		}),
		oauthProvider({
			loginPage: "/login",
			consentPage: "/consent",
		}),
		cimd({
			fetchClientMetadataResource: async () => new Response("{}"),
		}),
		passkey({
			rpID: "localhost",
			rpName: "App",
			origin: "http://localhost:3000",
		}),
		scim({ connections: [] }),
		sso(),
		stripe({
			stripeClient: new Stripe("sk_test_"),
			stripeWebhookSecret: "whsec_test",
		}),
	],
});
