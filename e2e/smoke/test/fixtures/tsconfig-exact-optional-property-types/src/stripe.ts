import { stripe } from "@cinaauth/stripe";
import { CinaAuth } from "cinaauth";
import { Stripe } from "stripe";

export const auth = CinaAuth({
	plugins: [
		stripe({
			stripeClient: new Stripe("sk_test_"),
			stripeWebhookSecret: "whsec_test",
		}),
	],
});
