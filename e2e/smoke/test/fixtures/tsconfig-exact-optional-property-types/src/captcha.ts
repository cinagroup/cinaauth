import { CinaAuth } from "cinaauth";
import { captcha } from "cinaauth/plugins";

export const auth = CinaAuth({
	plugins: [
		captcha({
			provider: "google-recaptcha",
			secretKey: "test-secret-key",
		}),
	],
});
