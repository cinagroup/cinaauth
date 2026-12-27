import { i18n } from "@cinaauth/i18n";
import { CinaAuth } from "cinaauth";

export const auth = CinaAuth({
	plugins: [
		i18n({
			translations: {
				en: { USER_NOT_FOUND: "User not found" },
			},
		}),
	],
});
