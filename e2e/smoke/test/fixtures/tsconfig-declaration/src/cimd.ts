import { cimd } from "@cinaauth/cimd";
import { oauthProvider } from "@cinaauth/oauth-provider";
import { CinaAuth } from "cinaauth";

export const auth = CinaAuth({
	plugins: [
		oauthProvider({
			loginPage: "/login",
			consentPage: "/consent",
		}),
		cimd({
			fetchClientMetadataResource: async () => new Response("{}"),
		}),
	],
});
