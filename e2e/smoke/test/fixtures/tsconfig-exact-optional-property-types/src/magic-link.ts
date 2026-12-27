import { CinaAuth } from "cinaauth";
import { magicLink } from "cinaauth/plugins";

export const auth = CinaAuth({
	plugins: [
		magicLink({
			sendMagicLink: async () => {},
		}),
	],
});
