# CinaSeek Admin browser checks

All three scripts require an explicit loopback origin and a short-lived, OIDC-authenticated Playwright `storageState` file. Use a local Admin instance backed by an isolated test identity service and a disposable database. Do not point a loopback proxy at a deployed instance.

## Capture a local session

Choose the port of your local Admin instance. Only HTTP or HTTPS origins on `localhost`, `127.0.0.1` and `[::1]` are accepted. Use a trusted certificate for HTTPS. Run the following in PowerShell from `apps/admin-console`.

```powershell
$env:CINASEEK_ADMIN_E2E_BASE_URL = "http://localhost:3000"
$statePath = Join-Path ([System.IO.Path]::GetTempPath()) "cinaseek-admin-$([guid]::NewGuid()).json"
pnpm exec playwright open --save-storage="$statePath" "$env:CINASEEK_ADMIN_E2E_BASE_URL/api/auth/oidc/login"
```

Complete the normal interactive login with a test administrator. For the write checks use a dedicated super administrator with the intended test organization active. Close the browser once Admin has loaded. Keep the file outside the repository. Never print, share or commit it.

## Read-only checks

```powershell
$env:CINASEEK_ADMIN_E2E_STORAGE_STATE = $statePath
node e2e/test.cjs
node e2e/test-full.cjs
```

The browser context blocks non-read requests and off-origin requests. The scripts exercise navigation and account details without editing an existing account. Historical PNGs remain untouched. If using installed Chrome instead of the bundled Chromium, set `CINASEEK_ADMIN_E2E_BROWSER_CHANNEL` to `chrome`.

## Opt in to disposable write checks

Use independently verified IDs from the local test fixture. Do not derive them by accepting whichever session is present. Organization membership alone does not isolate platform-wide administrator operations.

```powershell
$env:CINASEEK_ADMIN_E2E_ADMIN_ID = Read-Host "Dedicated test administrator ID"
$env:CINASEEK_ADMIN_E2E_ORG_ID = Read-Host "Active test organization ID"
$env:CINASEEK_ADMIN_E2E_ALLOW_WRITES = "1"
try {
    node e2e/test-features.cjs
} finally {
    Remove-Item Env:CINASEEK_ADMIN_E2E_ALLOW_WRITES
    Remove-Item Env:CINASEEK_ADMIN_E2E_ADMIN_ID
    Remove-Item Env:CINASEEK_ADMIN_E2E_ORG_ID
}
```

The feature script checks the current administrator and active organization before each write, including cleanup. It uses unique run markers and IDs returned by creation or rotation. It checks the save notification on a disposable user, the reset response on that new account, organization membership and its creation audit event, personal key rotation, policy display and batch selection. An empty batch must return the specific validation error. The reset check does not exercise an enrolled hardware factor.

The script attempts cleanup in reverse order even if a check fails. If authentication expires, the organization changes or a response is lost, discard the isolated database or reconcile that run in the test environment before retrying. No test adopts a resource by shared name or list position.

## Remove local state

```powershell
Remove-Item -LiteralPath $statePath
Remove-Item Env:CINASEEK_ADMIN_E2E_STORAGE_STATE
Remove-Item Env:CINASEEK_ADMIN_E2E_BASE_URL
```
