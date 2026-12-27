/**
 * @see https://github.com/better-auth/better-auth/issues/13352
 */

import { scim } from "@cinaauth/scim";
import { CinaAuth } from "cinaauth";

export const auth = CinaAuth({
	plugins: [scim({ connections: [] })],
});

export const authWithManagedConnections = CinaAuth({
	plugins: [
		scim({
			connections: [],
			managedConnections: {
				credentialHashSecret: "at-least-32-characters-long-secret",
			},
		}),
	],
});
