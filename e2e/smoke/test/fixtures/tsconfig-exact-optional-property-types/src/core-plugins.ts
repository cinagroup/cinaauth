import { CinaAuth } from "cinaauth";
import {
	admin,
	anonymous,
	bearer,
	customSession,
	deviceAuthorization,
	lastLoginMethod,
	multiSession,
	oAuthProxy,
	oneTap,
	openAPI,
	twoFactor,
} from "cinaauth/plugins";

export const auth = CinaAuth({
	plugins: [
		anonymous(),
		twoFactor(),
		openAPI(),
		bearer(),
		admin(),
		multiSession(),
		oAuthProxy(),
		oneTap(),
		customSession(async (session) => session),
		deviceAuthorization(),
		lastLoginMethod(),
	],
});
