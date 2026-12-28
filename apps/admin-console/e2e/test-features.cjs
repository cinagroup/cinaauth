/** Local write checks with a short-lived OIDC storageState and disposable fixtures. */
const { chromium, expect } = require("@playwright/test");
const {
	assertAuthenticatedAdminPage,
	createAuthenticatedContext,
	resolveAdminOrigin,
} = require("./authenticated-context.cjs");
const { withTestResources } = require("./test-resources.cjs");

async function run() {
	const base = resolveAdminOrigin();
	const browser = await chromium.launch({
		headless: true,
		channel: process.env.CINASEEK_ADMIN_E2E_BROWSER_CHANNEL,
	});
	try {
		const context = await createAuthenticatedContext(browser, {
			viewport: { width: 1440, height: 900 },
			locale: "zh-CN",
		});
		const page = await context.newPage();
		async function visit(path) {
			await page.goto(base + path);
			assertAuthenticatedAdminPage(page, base);
			await expect(page).toHaveURL(base + path);
			await expect(page.locator("main h1").first()).toBeVisible();
		}
		await visit("/dashboard");
		await withTestResources(context, async (test) => {
			const { marker, user, read } = test;
			await visit("/organizations");
			const orgId = await test.createOrganization();
			const orgs = await read("organizations");
			expect(
				(orgs.organizations ?? orgs).some(
					(o) => o.slug === marker && o.id === orgId,
				),
			).toBe(true);
			await visit("/organizations/" + orgId);
			const members = await read("organizations/" + orgId + "/members");
			expect(
				members.members.some(
					(member) => member.userId === process.env.CINASEEK_ADMIN_E2E_ADMIN_ID,
				),
			).toBe(true);
			await expect(
				page.getByRole("button", { name: /邀请|Invite/ }).first(),
			).toBeVisible();
			await expect
				.poll(
					async () =>
						(await read("audit?action=org.create&targetId=" + orgId)).rows,
					{
						message: "Missing successful audit event for the test organization",
					},
				)
				.toContainEqual(
					expect.objectContaining({
						action: "org.create",
						targetType: "organization",
						targetId: orgId,
						result: "success",
					}),
				);
			console.log("✓ Test organization, membership and creation audit event");

			const keyId = await test.createKey();
			const keys = async () => (await read("api-keys")).apiKeys;
			const hasKey = async (id, enabled) =>
				(await keys()).some(
					(key) =>
						key.id === id && key.name === marker && key.enabled === enabled,
				);
			expect(await hasKey(keyId, true)).toBe(true);
			await visit("/api-keys");
			await expect(
				page
					.getByRole("row")
					.filter({ hasText: marker })
					.getByRole("button", { name: /轮换|Rotate/ }),
			).toBeVisible();
			await test.toggleKey(keyId, false);
			expect(await hasKey(keyId, false)).toBe(true);
			// Rotation explicitly rejects disabled keys.
			await test.toggleKey(keyId, true);
			expect(await hasKey(keyId, true)).toBe(true);
			const newId = await test.rotateKey(keyId);
			expect(await hasKey(newId, true)).toBe(true);
			expect((await keys()).some((key) => key.id === keyId)).toBe(false);
			await test.deleteKey(newId);
			expect((await keys()).some((key) => key.id === newId)).toBe(false);
			console.log("✓ Key creation, toggle, rotation and deletion");

			await visit("/users/" + user.id);
			await expect(page.locator("main h1")).toHaveText(user.email);
			await expect(
				page.getByRole("button", { name: /模拟|Impersonate/i }),
			).toBeEnabled();
			const name = marker + " updated";
			await test.allowRename(page, name);
			await page.locator("#name").fill(name);
			await page.locator("main form button[type=submit]").click();
			await expect(
				page.locator('[data-sonner-toast][data-type="success"]'),
			).toBeVisible();
			expect((await read("users/" + user.id)).user.name).toBe(name);
			console.log(
				"✓ Synthetic user detail, impersonation control and saved name",
			);
			const reset = await test.resetFactor();
			expect(reset.status).toBe(true);
			expect((await read("users/" + user.id)).user.twoFactorEnabled).toBe(
				false,
			);
			console.log("✓ Reset API on a fresh user (no enrolled factor)");

			await visit("/settings/security");
			const security = await read("settings/security");
			expect(security.readOnly).toBe(true);
			expect(security.rateLimit.max).toBeGreaterThan(0);
			console.log("✓ Read-only rate limit policy");

			await visit("/users");
			const invalid = await test.emptyBatch();
			expect(invalid.status()).toBe(400);
			expect(await invalid.json()).toMatchObject({
				ok: false,
				error: "No userIds provided",
			});
			await page.locator("main input").first().fill(user.email);
			const row = page.getByRole("row").filter({ hasText: user.email });
			await expect(page.locator("main tbody tr")).toHaveCount(1);
			await row.getByRole("checkbox").click();
			await expect(page.getByText(/已选择 1 项|1 selected/i)).toBeVisible();
			await page
				.locator("main input")
				.first()
				.fill("missing-" + marker);
			await expect(page.getByText(/已选择 1 项|1 selected/i)).toHaveCount(0);
			await expect(page.getByText(/暂无用户|No users/i)).toBeVisible();
			console.log("✓ Empty batch rejected and stale selection cleared");
		});
		console.log("✓ Test resources cleaned up");
	} finally {
		await browser.close();
	}
}

run().catch((error) => {
	console.error("E2E failed", error.message.split("\n")[0]);
	process.exitCode = 1;
});
