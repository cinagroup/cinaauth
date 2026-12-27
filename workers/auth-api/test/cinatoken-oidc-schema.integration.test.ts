import type { SQLInputValue } from "node:sqlite";
import { DatabaseSync } from "node:sqlite";
import { ADMIN_OIDC_CLIENT_SECRET_PREFIX } from "@cinaauth/auth-web-contract";
import { getTestInstance } from "cinaauth/test";
import { expect, it } from "vitest";
import {
	CINATOKEN_OIDC_CLIENT_ID,
	ensureCinatokenOidcClient,
} from "../src/cinatoken-oidc-client";
import { createAuthPlugins } from "../src/plugins";
import { makeOriginEnv } from "./origin-test-env";

/** @see ../../../packages/oauth-provider/src/schema.ts */
it("provisions and refreshes the confidential CinaToken web client on the current provider schema", async () => {
	const origin = "https://token.seek.example";
	const env = makeOriginEnv({ CINAAUTH_CINATOKEN_ORIGIN: origin });
	const plugins = createAuthPlugins(env).filter(
		(plugin) => plugin.id === "jwt" || plugin.id === "oauth-provider",
	);
	const { auth } = await getTestInstance({
		baseURL: env.CINAAUTH_URL,
		plugins,
	});
	const database = auth.options.database;
	if (!(database instanceof DatabaseSync)) throw new Error("Expected SQLite");
	const query = async (sql: string, values: unknown[]) =>
		database
			.prepare(sql)
			.run(
				Object.fromEntries(
					values.map((value, i) => [
						`$${i + 1}`,
						value instanceof Date
							? value.toISOString()
							: typeof value === "boolean"
								? Number(value)
								: (value as SQLInputValue),
					]),
				),
			);
	const secret = ADMIN_OIDC_CLIENT_SECRET_PREFIX + crypto.randomUUID();
	await ensureCinatokenOidcClient({ query }, secret, origin);
	database
		.prepare(
			'UPDATE "oauthClient" SET "applicationType" = ?, "requirePKCE" = 0 WHERE "clientId" = ?',
		)
		.run("native", CINATOKEN_OIDC_CLIENT_ID);
	await ensureCinatokenOidcClient({ query }, secret, origin);
	expect(
		database
			.prepare(
				`SELECT c."applicationType", c."tokenEndpointAuthMethod", c."requirePKCE",
		 c."skipConsent", c."redirectUris", r."resourceId"
		 FROM "oauthClient" c JOIN "oauthClientResource" r ON r."clientId" = c."clientId"
		 WHERE c."clientId" = ?`,
			)
			.all(CINATOKEN_OIDC_CLIENT_ID),
	).toEqual([
		{
			applicationType: "web",
			tokenEndpointAuthMethod: "client_secret_basic",
			requirePKCE: 1,
			skipConsent: 0,
			redirectUris: JSON.stringify([origin + "/api/auth/cinaauth/callback"]),
			resourceId: origin,
		},
	]);
});
