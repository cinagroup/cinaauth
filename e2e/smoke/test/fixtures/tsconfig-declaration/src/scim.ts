import { scim } from "@cinaauth/scim";
import { CinaAuth } from "cinaauth";

/**
 * @see https://github.com/better-auth/better-auth/issues/13316
 *
 * Declaration emit must not produce TS4023 for SCIMDiscoveryAttribute
 * when using the SCIM plugin.
 */
export const createAuth = () =>
	CinaAuth({ plugins: [scim({ connections: [] })] });
