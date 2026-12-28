const { randomUUID } = require("node:crypto");
const {
	assertTestSession,
	resolveAdminOrigin,
} = require("./authenticated-context.cjs");

/**
 * Own only resources returned by this run's successful create calls.
 * Session and target checks also apply to cleanup. Never adopt a list result.
 */
async function withTestResources(context, check, environment = process.env) {
	const origin = resolveAdminOrigin(environment);
	const base = origin + "/api/admin/";
	const marker = "e2e-" + randomUUID().slice(0, 24);
	const email = marker + "@example.invalid";
	const owned = new Map();

	async function read(path) {
		const response = await context.request.get(base + path, {
			maxRedirects: 0,
		});
		return data(response);
	}

	async function data(response) {
		if (response.status() !== 200)
			throw new Error("E2E request failed with HTTP " + response.status());
		const body = await response.json();
		if (body.ok !== true || !body.data)
			throw new Error("E2E request did not return a successful result.");
		return body.data;
	}

	async function authorize() {
		assertTestSession(await read("session"), environment);
	}

	async function write(method, path, body) {
		await authorize();
		return context.request.fetch(base + path, {
			method,
			data: body,
			headers: { origin },
			maxRedirects: 0,
		});
	}

	function remember(kind, resource) {
		if (
			!resource ||
			typeof resource.id !== "string" ||
			!/^[a-zA-Z0-9_-]+$/.test(resource.id) ||
			resource.id === environment.CINASEEK_ADMIN_E2E_ADMIN_ID ||
			resource.id === environment.CINASEEK_ADMIN_E2E_ORG_ID ||
			resource.name !== marker ||
			(kind === "users" &&
				(resource.email !== email || resource.role !== "user")) ||
			(kind === "organizations" && resource.slug !== marker)
		) {
			throw new Error("E2E create response did not match this run.");
		}
		const path = kind + "/" + resource.id;
		owned.set(path, kind);
		return path;
	}

	function requireOwned(path, kind) {
		if (owned.get(path) !== kind)
			throw new Error("E2E target does not belong to this run.");
	}

	async function remove(path) {
		const kind = owned.get(path);
		if (!kind) throw new Error("E2E cleanup refused an unknown resource.");
		const response =
			kind === "organizations"
				? await write("POST", path + "/delete", {})
				: await write("DELETE", path);
		await data(response);
		owned.delete(path);
	}

	try {
		await authorize();
		const { user } = await data(
			await write("POST", "users/create", {
				name: marker,
				email,
				role: "user",
			}),
		);
		const userPath = remember("users", user);
		const userUrl = base + userPath;
		await check({
			user,
			marker,
			read,
			// Only permit the UI's expected name-only PATCH of this new account.
			async allowRename(page, name) {
				await page.route(userUrl, async (route) => {
					if (route.request().method() !== "PATCH") return route.fallback();
					const body = route.request().postDataJSON();
					if (body?.name !== name || Object.keys(body).length !== 1)
						return route.abort();
					requireOwned(userPath, "users");
					await authorize();
					const response = await route.fetch({ maxRedirects: 0 });
					if (response.status() !== 200) return route.abort();
					return route.fulfill({ response });
				});
			},
			async resetFactor() {
				requireOwned(userPath, "users");
				return data(await write("POST", userPath + "/reset-2fa", {}));
			},
			async createOrganization() {
				const org = await data(
					await write("POST", "organizations", {
						name: marker,
						slug: marker,
						keepCurrentActiveOrganization: true,
					}),
				);
				remember("organizations", org);
				return org.id;
			},
			async createKey() {
				const key = await data(
					await write("POST", "api-keys", { name: marker }),
				);
				remember("api-keys", key);
				if (!key.key) throw new Error("E2E key was not issued.");
				return key.id;
			},
			async toggleKey(id, enabled) {
				const path = "api-keys/" + id;
				requireOwned(path, "api-keys");
				await data(await write("POST", path + "/toggle", { enabled }));
			},
			async rotateKey(id) {
				const path = "api-keys/" + id;
				requireOwned(path, "api-keys");
				const replacement = await data(
					await write("POST", path + "/rotate", {}),
				);
				remember("api-keys", replacement);
				if (replacement.id === id)
					throw new Error("E2E rotation retained the original ID.");
				owned.delete(path);
				if (!replacement.key) throw new Error("E2E replacement key missing.");
				return replacement.id;
			},
			async deleteKey(id) {
				const path = "api-keys/" + id;
				requireOwned(path, "api-keys");
				await remove(path);
			},
			emptyBatch: () =>
				write("POST", "users/batch", { action: "ban", userIds: [] }),
		});
	} finally {
		const failures = [];
		for (const path of [...owned.keys()].reverse()) {
			try {
				await remove(path);
			} catch {
				failures.push(path);
			}
		}
		if (failures.length)
			throw new Error("E2E cleanup incomplete for " + failures.join(", "));
	}
}

module.exports = { withTestResources };
