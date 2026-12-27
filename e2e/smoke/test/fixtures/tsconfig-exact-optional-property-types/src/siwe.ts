import { CinaAuth } from "cinaauth";
import { siwe } from "cinaauth/plugins";

export const auth = CinaAuth({
	plugins: [
		siwe({
			domain: "example.com",
			getNonce: async () => "testnonce",
			verifyMessage: async () => true,
		}),
	],
});
