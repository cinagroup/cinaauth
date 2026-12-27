import { CinaAuth } from "cinaauth";
import { genericOAuth } from "cinaauth/plugins";

export const auth = CinaAuth({
	plugins: [
		genericOAuth({
			config: [
				{
					providerId: "example",
					clientId: "example-client-id",
					discoveryUrl: "https://example.com/.well-known/openid-configuration",
				},
			],
		}),
	],
});
