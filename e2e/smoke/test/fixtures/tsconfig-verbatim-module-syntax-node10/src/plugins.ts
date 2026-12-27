import { CinaAuth } from "cinaauth";
import {
	admin,
	anonymous,
	bearer,
	captcha,
	customSession,
	deviceAuthorization,
	emailOTP,
	genericOAuth,
	haveIBeenPwned,
	jwt,
	lastLoginMethod,
	magicLink,
	multiSession,
	oAuthProxy,
	oauthPopup,
	oneTap,
	oneTimeToken,
	openAPI,
	phoneNumber,
	siwe,
	testUtils,
	twoFactor,
	username,
} from "cinaauth/plugins";

export const auth = CinaAuth({
	plugins: [
		admin(),
		anonymous(),
		bearer(),
		captcha({
			provider: "google-recaptcha",
			secretKey: "test-secret-key",
		}),
		customSession(async (session) => session),
		deviceAuthorization(),
		emailOTP({
			sendVerificationOTP: async () => {},
		}),
		genericOAuth({
			config: [
				{
					providerId: "example",
					clientId: "example-client-id",
					discoveryUrl: "https://example.com/.well-known/openid-configuration",
				},
			],
		}),
		haveIBeenPwned(),
		jwt(),
		lastLoginMethod(),
		magicLink({
			sendMagicLink: async () => {},
		}),
		multiSession(),
		oauthPopup(),
		oAuthProxy(),
		oneTap(),
		oneTimeToken(),
		openAPI(),
		phoneNumber(),
		siwe({
			domain: "example.com",
			getNonce: async () => "testnonce",
			verifyMessage: async () => true,
		}),
		testUtils(),
		twoFactor(),
		username(),
	],
});
