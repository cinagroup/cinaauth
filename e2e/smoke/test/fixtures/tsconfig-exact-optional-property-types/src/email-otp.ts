import { CinaAuth } from "cinaauth";
import { emailOTP } from "cinaauth/plugins";

export const auth = CinaAuth({
	plugins: [
		emailOTP({
			sendVerificationOTP: async () => {},
		}),
	],
});
