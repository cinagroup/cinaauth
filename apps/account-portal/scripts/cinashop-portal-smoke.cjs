// Run after a local Next build. Loopback only, with a disposable in-process Auth Worker binding.
const { chromium } = require("playwright");
const { spawn } = require("node:child_process");
const { mkdirSync, symlinkSync, existsSync } = require("node:fs");
const { resolve } = require("node:path");
const assert = require("node:assert/strict");
const output = resolve(process.argv[2]);
mkdirSync(output, { recursive: true });
const origin = "http://127.0.0.1:34827";
const provider = "http://127.0.0.1:34828";
const session = {
	user: { id: "sample-buyer", name: "Demo Buyer", email: "buyer@example.test" },
	session: { id: "fixture", token: "local-only", userId: "sample-buyer" },
};
const capabilities = {
	version: 5,
	methods: {
		emailPassword: false,
		emailOtp: true,
		magicLink: false,
		phoneOtp: false,
		username: false,
		passkey: false,
		anonymous: false,
		twoFactor: true,
		siwe: false,
		sso: false,
	},
	oauthProviders: [],
	oneTap: false,
	oneTapClientId: null,
	captcha: {
		enabled: false,
		provider: null,
		siteKey: null,
		action: null,
		protectedEndpoints: [],
	},
	billing: false,
};
const fixture = async (req) => {
	let data = null;
	const { pathname, origin: host } = new URL(req.url);
	assert.equal(host, provider);
	if (pathname.endsWith("/capabilities")) data = capabilities;
	else if (pathname.endsWith("/list-device-sessions")) data = [session];
	else if (pathname.endsWith("/get-session")) data = session;
	else if (pathname.endsWith("/public-client"))
		data = {
			client_name:
				new URL(req.url).searchParams.get("client_id") === "cinashop-h5"
					? "CinaShop H5"
					: "CinaShop PC",
		};
	else if (pathname.endsWith("/organization/list"))
		data = [{ id: "demo-org", name: "Demo Organization", slug: "demo" }];
	else if (pathname.endsWith("/list")) data = [];
	else console.log("Unrecognized local API", pathname);
	return Response.json(data, { headers: { "Cache-Control": "no-store" } });
};
const standalone = resolve(".next/standalone/apps/account-portal");
function mountAssets() {
	for (const subdir of ["public", ".next/static"]) {
		const source = resolve(subdir),
			destination = resolve(standalone, subdir);
		if (existsSync(source) && !existsSync(destination))
			symlinkSync(source, destination, "dir");
	}
}
async function run() {
	mountAssets();
	const next = spawn(
		process.execPath,
		[__filename, output, "--fixture-server"],
		{
			stdio: ["ignore", "inherit", "inherit"],
			env: {
				HOSTNAME: "127.0.0.1",
				PORT: "34827",
				NODE_PATH: process.env.NODE_PATH,
				CINAAUTH_URL: provider,
				NEXT_TELEMETRY_DISABLED: "1",
				CINAAUTH_REQUIRE_AUTH_WORKER_BINDING: "false",
			},
		},
	);
	let browser;
	try {
		await new Promise((ok, fail) => {
			const timer = setTimeout(() => fail(Error("Next did not start")), 30000);
			next.on("exit", () => {
				clearTimeout(timer);
				fail(Error("Next exited before QA"));
			});
			async function ready() {
				try {
					const response = await fetch(origin + "/sign-in?ui_locales=zh-TW");
					const html = await response.text();
					assert.equal(response.status, 200);
					assert.ok(/<html[^>]+lang="zh-TW"/.test(html));
					clearTimeout(timer);
					ok();
				} catch (error) {
					if (error.cause?.code !== "ECONNREFUSED") {
						clearTimeout(timer);
						fail(error);
						return;
					}
					setTimeout(ready, 250);
				}
			}
			ready().catch(fail);
		});
		browser = await chromium.launch({
			executablePath: process.env.CHROME_BIN,
			headless: true,
		});
		for (const width of [1280, 390]) {
			const context = await browser.newContext({
				viewport: { width, height: width === 390 ? 844 : 920 },
				locale: "en-US",
				colorScheme: "dark",
			});
			const page = await context.newPage();
			page.setDefaultTimeout(8000);
			const errors = [];
			page.on("response", (response) => {
				if (response.status() >= 400)
					console.log(
						"HTTP",
						response.status(),
						new URL(response.url()).pathname,
					);
			});
			page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
			const mockPath = "/api/auth/email-otp/send-verification-otp";
			let otpAttempts = 0;
			page.on("console", (m) => {
				if (m.type() !== "error") return;
				if (
					m.location().url.startsWith(origin + mockPath) &&
					m.text().includes("the server responded with a status of 400")
				)
					return;
				errors.push(m.text().slice(0, 180));
			});
			await page.route("**/*", (r) =>
				new URL(r.request().url()).origin === origin
					? r.continue()
					: r.fulfill({ status: 204 }),
			);
			const go = async (path, heading) => {
				await page.goto(origin + path);
				assert.equal(page.url(), origin + path);
				await page.getByRole("heading", { name: heading }).first().waitFor();
				await page.waitForLoadState("networkidle");
				assert.ok(await page.title());
				assert.equal(
					await page.locator("nextjs-portal, vite-error-overlay").count(),
					0,
				);
				assert.ok((await page.locator("body").innerText()).length > 24);
				assert.ok(
					await page.evaluate(
						() => document.documentElement.scrollWidth <= innerWidth,
					),
				);
				console.log("PASS", width, path.split("?")[0], await page.title());
			};
			const language = async (name) =>
				page.getByRole("button", { name, exact: true }).click();
			const scheme = async (mode, dark) => {
				await page.locator("select").first().selectOption(mode);
				await page.waitForFunction(
					(value) =>
						document.documentElement.classList.contains("dark") === value,
					dark,
				);
			};
			await go("/sign-in?ui_locales=zh-TW", "登入或建立帳戶");
			await page.locator('input[type="email"]').fill("test@example.test");
			await page.route("**" + mockPath + "*", (r) => {
				otpAttempts++;
				return r.fulfill({
					status: 400,
					json: { message: "provider-internal-test-only" },
				});
			});
			await page.getByRole("button", { name: "傳送登入驗證碼" }).click();
			await page.getByText("無法傳送驗證碼，請稍後重試。").waitFor();
			await language("切换到简体中文");
			await page.getByText("无法发送验证码，请稍后重试。").waitFor();
			await page.getByText("登录或创建账户", { exact: true }).waitFor();
			await scheme("dark", true);
			await language("Switch to English");
			await scheme("light", false);
			await page.getByText("Unable to send the verification code.").waitFor();
			assert.ok(
				!(await page.locator("body").innerText()).includes(
					"provider-internal-test-only",
				),
			);
			await page
				.getByText("Sign in or create your account", { exact: true })
				.waitFor();
			assert.equal(
				await page.locator('input[type="email"]').inputValue(),
				"test@example.test",
			);
			await language("切換至繁體中文");
			await scheme("system", true);
			await page.emulateMedia({ colorScheme: "light" });
			await page.waitForFunction(() =>
				document.documentElement.classList.contains("light"),
			);
			await page.emulateMedia({ colorScheme: "dark" });
			await page.waitForFunction(() =>
				document.documentElement.classList.contains("dark"),
			);
			const client = width === 390 ? "CinaShop H5" : "CinaShop PC";
			const consentQuery =
				"client_id=" +
				(width === 390 ? "cinashop-h5" : "cinashop-pc") +
				"&scope=openid+email&ui_locales=en&state=local-test&ba_param=state&ba_param=client_id&ba_param=scope&ba_param=ui_locales&sig=local-fixture";
			const demoOrg = {
				id: "demo-org",
				name: "Demo Organization",
				slug: "demo",
			};
			await page.route("**/api/auth/multi-session/set-active*", (r) =>
				r.fulfill({ json: session }),
			);
			await page.route("**/api/auth/organization/set-active*", (r) =>
				r.fulfill({ json: demoOrg }),
			);
			await page.route("**/test-return?*", (route) =>
				route.fulfill({
					status: 200,
					contentType: "text/html",
					body: "<title>Shop</title>Returned to the local test buyer",
				}),
			);
			const navigations = [];
			page.on("request", (r) => {
				if (
					r.isNavigationRequest() &&
					r.url().startsWith(origin + "/test-return?")
				)
					navigations.push(r.url());
			});
			const continued = [];
			await page.route("**/api/auth/oauth2/continue*", (route) => {
				const data = route.request().postDataJSON();
				continued.push(data);
				return route.fulfill({
					json: {
						redirect: true,
						url:
							origin +
							"/test-return?step=" +
							(data.selected ? "account" : "organization"),
					},
				});
			});
			for (const [step, title, label, field] of [
				["account", "選擇帳號", "Demo Buyer", "selected"],
				["organization", "選擇組織", "Demo Organization", "postLogin"],
			]) {
				await go("/oauth/select-" + step + "?" + consentQuery, title);
				assert.equal(
					await page.locator("select").first().inputValue(),
					"system",
				);
				await page.getByText(label, { exact: true }).first().click();
				const expected = origin + "/test-return?step=" + step;
				await page.waitForURL(expected);
				await page.getByText("Returned to the local test buyer").waitFor();
				assert.deepEqual(navigations.splice(0), [expected]);
				assert.equal(continued.length, 1);
				const payload = continued.shift();
				assert.equal(payload[field], true);
				assert.equal(payload.oauth_query, consentQuery);
			}
			await go(
				"/oauth/consent?" + consentQuery,
				"允許 " + client + " 存取你的帳號嗎？",
			);
			await page.getByText("讀取你的電子郵件地址及其驗證狀態。").waitFor();
			const original = page.url();
			await language("Switch to English");
			await page
				.getByRole("button", { name: "Allow and continue to " + client })
				.waitFor();
			assert.equal(page.url(), original);
			await language("切換至繁體中文");
			await page
				.getByRole("button", { name: "取消並返回 " + client })
				.waitFor();
			await page.screenshot({
				path: output + "/accounts-consent-" + width + ".jpg",
				quality: 86,
				fullPage: true,
			});
			const accept = width === 1280;
			let submitted;
			const destination =
				origin +
				"/test-return?state=local-test&" +
				(accept ? "code=local" : "error=access_denied");
			await page.route("**/api/auth/oauth2/consent*", (route) => {
				submitted = route.request().postDataJSON();
				return route.fulfill({
					status: 200,
					json: { redirect: true, url: destination },
				});
			});
			await page
				.getByRole("button", {
					name: (accept ? "允許並前往 " : "取消並返回 ") + client,
				})
				.click();
			await page.waitForURL(destination);
			await page.getByText("Returned to the local test buyer").waitFor();
			assert.deepEqual(navigations, [destination]);
			assert.equal(submitted.accept, accept);
			assert.equal(submitted.oauth_query, consentQuery);
			await go("/two-factor", "驗證器驗證");
			await page.getByRole("link", { name: "使用備用碼" }).click();
			await page.getByRole("heading", { name: "備用碼驗證" }).waitFor();
			await page.locator('button[type="submit"]').click();
			await page
				.getByText("輸入儲存的備用碼", { exact: true })
				.first()
				.waitFor();
			await language("Switch to English");
			await page
				.getByText("Enter a saved backup code", { exact: true })
				.first()
				.waitFor();
			assert.equal(otpAttempts, 1);
			assert.deepEqual(errors, []);
			await context.close();
		}
	} finally {
		if (browser) await browser.close();
		next.kill("SIGTERM");
	}
}
// The cross-repository browser run forwards the actual portal requests to
// the parent's isolated provider over IPC. It has no public HTTP fallback.
if (process.argv[3] === "--provider-server") {
	mountAssets();
	assert.ok(process.send);
	assert.equal(process.env.HOSTNAME, "127.0.0.1");
	assert.equal(process.env.CINAAUTH_REQUIRE_AUTH_WORKER_BINDING, "true");
	const waiting = new Map();
	let nextId = 0;
	process.on("disconnect", () => process.exit(0));
	process.on("message", ({ id, status, headers, body }) => {
		const finish = waiting.get(id);
		if (!finish) return;
		waiting.delete(id);
		finish(new Response(body || null, { status, headers }));
	});
	const binding = async (req) => {
		const target = new URL(req.url);
		assert.equal(target.origin, "https://auth.staging.cinaseek.si");
		if (target.pathname.endsWith("/capabilities"))
			return Response.json(capabilities);
		const body = await req.text();
		return new Promise((resolve, reject) => {
			const id = ++nextId;
			const timeout = setTimeout(() => {
				waiting.delete(id);
				reject(Error("Local provider timed out"));
			}, 12000);
			waiting.set(id, (res) => {
				clearTimeout(timeout);
				resolve(res);
			});
			process.send({
				id,
				url: req.url,
				method: req.method,
				headers: [...req.headers],
				body,
			});
		});
	};
	globalThis[Symbol.for("__cloudflare-context__")] = {
		env: { AUTH_WORKER: { fetch: binding } },
	};
	require(resolve(standalone, "server.js"));
} else if (process.argv[3] === "--fixture-server") {
	globalThis[Symbol.for("__cloudflare-context__")] = {
		env: { AUTH_WORKER: { fetch: fixture } },
	};
	require(resolve(standalone, "server.js"));
} else {
	run().catch((error) => {
		console.error(error);
		process.exitCode = 1;
	});
}
