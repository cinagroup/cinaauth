import { describe, expect, it } from "vitest";
import {
	buildAccountSignInPath,
	getAccountCallbackURL,
	getSignInAlert,
	sanitizeAccountCallbackURL,
} from "./sign-in-experience";

describe("sign-in experience copy", () => {
	it("does not render an alert when no error is present", () => {
		expect(getSignInAlert(null)).toBeNull();
	});

	it("keeps provider failures generic and actionable", () => {
		expect(getSignInAlert("access_denied")).toEqual({
			title: "Sign-in wasn’t completed",
			description: "Try again or choose another secure sign-in method.",
		});
	});

	it("keeps direct post-login navigation on the account portal", () => {
		expect(sanitizeAccountCallbackURL("/dashboard?tab=security")).toBe(
			"/dashboard?tab=security",
		);
		expect(sanitizeAccountCallbackURL("https://attacker.example/collect")).toBe(
			"/dashboard",
		);
		expect(sanitizeAccountCallbackURL("//attacker.example/collect")).toBe(
			"/dashboard",
		);
	});

	it("uses the canonical callbackURL parameter and accepts the legacy device-flow alias", () => {
		const deviceSignInURL = new URL(
			buildAccountSignInPath("/device"),
			"https://accounts.auth.cinaseek.si",
		);
		expect(deviceSignInURL.pathname).toBe("/sign-in");
		expect(deviceSignInURL.searchParams.get("callbackURL")).toBe("/device");
		expect(deviceSignInURL.searchParams.has("callbackUrl")).toBe(false);
		expect(
			new URL(
				buildAccountSignInPath("https://attacker.example/collect"),
				"https://accounts.auth.cinaseek.si",
			).searchParams.get("callbackURL"),
		).toBe("/dashboard");

		expect(
			getAccountCallbackURL(
				new URLSearchParams("callbackURL=%2Fdashboard%2Fsecurity"),
			),
		).toBe("/dashboard/security");
		expect(
			getAccountCallbackURL(new URLSearchParams("callbackUrl=%2Fdevice")),
		).toBe("/device");
	});
});
