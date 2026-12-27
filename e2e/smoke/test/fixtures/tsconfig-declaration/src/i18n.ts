import { i18n } from "@cinaauth/i18n";
import { CinaAuth } from "cinaauth";

/**
 * @see https://github.com/better-auth/better-auth/issues/13471
 *
 * Declaration emit must not produce TS4023 for MiddlewareOptions
 * when using the i18n plugin.
 */
export const auth = CinaAuth({
	plugins: [
		i18n({
			translations: {
				en: { USER_NOT_FOUND: "User not found" },
			},
		}),
	],
});
