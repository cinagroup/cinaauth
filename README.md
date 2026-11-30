<div align="center">
  <picture>
    <source srcset="./.github/assets/cinagroup-horizontal-white.png" media="(prefers-color-scheme: dark)"/>
    <source srcset="./.github/assets/cinagroup-horizontal.png" media="(prefers-color-scheme: light)"/>
    <img src="./.github/assets/cinagroup-horizontal.png" alt="CinaGroup Logo" width="416" height="144"/>
  </picture>

  [![npm](https://img.shields.io/npm/dm/cinaauth?style=flat&colorA=000000&colorB=000000)](https://npm.chart.dev/cinaauth?primary=neutral&gray=neutral&theme=dark)
  [![npm version](https://img.shields.io/npm/v/cinaauth.svg?style=flat&colorA=000000&colorB=000000)](https://www.npmjs.com/package/cinaauth)
  [![GitHub stars](https://img.shields.io/github/stars/cinagroup/cinaauth?style=flat&colorA=000000&colorB=000000)](https://github.com/cinagroup/cinaauth/stargazers)

  <p>
    <a href="https://discord.gg/cinaauth">Discord</a>
    ·
    <a href="https://cinagroup.com">Website</a>
    ·
    <a href="./docs/content/docs/installation.mdx">Documentation</a>
    ·
    <a href="https://github.com/cinagroup/cinaauth/issues">Issues</a>
  </p>
</div>

## CinaAuth

CinaAuth is a framework-agnostic authentication and authorization framework for
TypeScript, designed for Node.js, Bun, Deno, and Cloudflare Workers. It combines
session management, database adapters, framework integrations, and plugins for
passwordless sign-in, organizations, and enterprise identity.

This monorepo also contains the CinaSeek account portal, administration console,
OpenID Connect acceptance client, and Cloudflare services for authentication,
message delivery, and privacy erasure.

## Features

- **Authentication:** Email/password and social sign-in, with plugins for
  [email codes](./docs/content/docs/plugins/email-otp.mdx),
  [magic links](./docs/content/docs/plugins/magic-link.mdx),
  [passkeys](./docs/content/docs/plugins/passkey.mdx), and
  [two-factor authentication](./docs/content/docs/plugins/2fa.mdx).
- **Sessions and access control:**
  [Session management](./docs/content/docs/concepts/session-management.mdx),
  [organizations and teams](./docs/content/docs/plugins/organization.mdx), and
  [administration](./docs/content/docs/plugins/admin.mdx).
- **Enterprise identity:**
  [OAuth 2.1 and OpenID Connect](./docs/content/docs/plugins/oauth-provider/index.mdx),
  [single sign-on](./packages/sso/README.md), and
  [SCIM provisioning](./packages/scim/README.md).
- **Data and integrations:** Database adapters, framework-specific clients,
  [API keys](./docs/content/docs/plugins/api-key/index.mdx),
  [audit logs](./docs/content/docs/plugins/audit-log.mdx), and
  [privacy controls](./docs/content/docs/plugins/privacy-center.mdx).

## Getting Started

Install the library in your application:

```bash
pnpm add cinaauth
```

Follow the [installation guide](./docs/content/docs/installation.mdx) to:

1. Set `CINAAUTH_SECRET` to a high-entropy value of at least 32 characters and
   `CINAAUTH_URL` to your application's base URL.
2. Create a `CinaAuth` instance, configure your database and authentication
   methods, and generate or migrate the required tables.
3. Mount `auth.handler` at `/api/auth/*` using your framework's route handler.
4. Create a client with `createAuthClient` from `cinaauth/client`, or use a
   framework-specific client such as `cinaauth/react`.

See [basic usage](./docs/content/docs/basic-usage.mdx) for sign-in and session
examples, and the [plugin catalog](./docs/content/docs/plugins/index.mdx) for
additional authentication methods and integrations.

## Repository Structure

| Path | Purpose |
| --- | --- |
| [`packages/cinaauth`](./packages/cinaauth) | Main library, clients, integrations, and built-in plugins |
| [`packages/core`](./packages/core) | Shared types and runtime utilities |
| [`packages/cli`](./packages/cli) | Schema generation, migrations, and project tooling |
| [`packages/`](./packages) | Database adapters, standalone plugins, and shared packages |
| [`apps/account-portal`](./apps/account-portal) | CinaSeek sign-in and account center |
| [`apps/admin-console`](./apps/admin-console) | Administration console |
| [`apps/oidc-client-demo`](./apps/oidc-client-demo) | OpenID Connect acceptance client |
| [`workers/auth-api`](./workers/auth-api) | Authoritative authentication API |
| [`workers/delivery`](./workers/delivery) | Email and SMS delivery service |
| [`workers/privacy-erasure`](./workers/privacy-erasure) | External-system account erasure orchestration |
| [`docs/`](./docs) | Next.js website and MDX documentation |
| [`demo/`](./demo) | Example applications |
| [`test/`](./test) and [`e2e/`](./e2e) | Shared tests and smoke, adapter, and integration suites |

## Local Development

Use the Node.js version in [`.nvmrc`](./.nvmrc) and the pnpm version declared in
[`package.json`](./package.json).

```bash
git clone https://github.com/cinagroup/cinaauth.git
cd cinaauth
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
```

Start the documentation site:

```bash
pnpm --filter docs dev
```

Run a focused test suite from the repository root:

```bash
pnpm vitest packages/cinaauth/src/plugins/organization --run
```

Database adapter tests require Docker services. See the
[contributing guide](./CONTRIBUTING.md) for setup, test conventions, branch
targeting, and changesets. Application and Worker environment requirements are
documented in their respective directories.

## Cloudflare Deployment

The Auth Worker owns identity data and connects to PostgreSQL through
Cloudflare Hyperdrive. The account portal and administration console are
separately deployed frontends that call this API. Delivery and privacy erasure
run as dedicated Workers.

Use the service guides for bindings, secrets, deployment order, and verification:

- [Auth API deployment and release gates](./workers/auth-api/DEPLOYMENT.md)
- [Account portal deployment](./apps/account-portal/CLOUDFLARE_DEPLOYMENT.md)
- [Delivery Worker deployment](./workers/delivery/DEPLOYMENT.md)
- [Privacy Erasure Worker deployment](./workers/privacy-erasure/DEPLOYMENT.md)
- [OIDC client configuration and verification](./apps/oidc-client-demo/README.md)

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) before
submitting changes, and use
[GitHub Issues](https://github.com/cinagroup/cinaauth/issues) for bug reports and
feature requests.

## Security

Report vulnerabilities privately through
[GitHub Security Advisories](https://github.com/cinagroup/cinaauth/security/advisories/new).
See [SECURITY.md](./SECURITY.md) for supported versions and disclosure policy.

## License

CinaAuth is released under the [MIT License](./LICENSE.md).
