# CinaAuth monorepo deployment architecture

## Objective

CinaAuth owns authentication policy, identity data, and session issuance. The
account and admin experiences share contracts and design primitives, but remain
separate Cloudflare Workers so a frontend incident does not automatically gain
the other frontend's routing or deployment authority.

## Workspace layout

```text
cinaauth/
  apps/
    account-portal/       # accounts.auth.cinaseek.si
    admin-console/        # admin.auth.cinaseek.si
  workers/
    auth-api/             # auth.cinaseek.si
    delivery/             # queued email/SMS delivery
    privacy-erasure/      # fail-closed downstream data erasure orchestration
  packages/
    auth-web-contract/    # DTOs, endpoint constants, roles and permissions
    auth-proxy/           # Service Binding request and cookie forwarding
    design-tokens/        # shared brand tokens, not a coupled application shell
```

The former standalone `C:\cinagroup\cinaadmin` repository is retained as a
recovery source. Its application source is integrated under
`apps/admin-console`; its Git history and working tree are not modified by this
migration.

## Deployment boundaries

| Deployment                        | Audience                                 | Authority                                                          | Cloudflare dependency                                                                 |
| --------------------------------- | ---------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `accounts.auth.cinaseek.si`       | normal users                             | login, recovery, account and organization self-service             | `AUTH_WORKER -> cinaauth-api`                                                         |
| `admin.auth.cinaseek.si`          | `super_admin`, `security_admin`          | privileged operational workflows                                   | `AUTH_WORKER -> cinaauth-api`                                                         |
| `auth.cinaseek.si`                | applications and internal frontends      | session issuance, policy enforcement, OAuth/OIDC and identity data | Hyperdrive, Durable Objects, Queues, `CINAAUTH_DELIVERY_SERVICE -> cinaauth-delivery` |
| `oidc-demo.auth.cinaseek.si`      | OIDC acceptance users | public authorization code client with PKCE | Worker assets |
| `delivery.auth.cinaseek.si`       | Auth Worker and provider acceptance only | signed email/SMS dispatch and per-channel readiness                | Resend or Cloudflare Email, Twilio, replay-prevention KV                              |
| `erasure.auth.cinaseek.si`        | Auth Worker only                         | idempotent downstream privacy erasure coordination                 | SQLite Durable Objects, signed HTTPS targets                                          |

Browser authentication stays same-origin on each frontend. Server route
handlers rebuild the upstream request and call the Auth Worker through Service
Binding. Public `auth.cinaseek.si` fetch is only the local-development fallback.
Every proxy response preserves separate `Set-Cookie` headers and disables
caching for authentication responses.

## Authorization model

`packages/auth-web-contract` is the source of truth for the admin role names and
permission matrix:

* `super_admin`: user lifecycle, role changes, bans, session revocation,
  impersonation, and statistics.
* `security_admin`: user/security reads, bans, session revocation, and
  statistics; no user creation/deletion, role changes, password changes, or
  impersonation.
* `user`: no admin permissions.

The Auth Worker enforces these permissions. Frontend checks only hide or disable
controls and are never treated as the security boundary. The admin console
forwards the acting user's session cookie; no service key bypass is required.

The same contract package also owns the versioned public authentication
capability DTO. Auth derives delivery-backed methods from the Delivery Worker's
authorized readiness response. Account surfaces treat missing, malformed, or
unavailable readiness as disabled, while Auth independently returns a fail-closed
503 before any delivery-producing endpoint reaches the authentication handler.

## Entry-point policy

* `/admin` on the account portal permanently redirects to
  `https://admin.auth.cinaseek.si`.
* The previous Accounts and Admin hosts redirect page reads to their new
  hosts. The former OIDC demo redirects its root. `demo-auth.cinagroup.com`
  retains its permanent Accounts page redirect. The aliases stay outside
  production Auth trust and Turnstile configuration.
* The issuer remains `https://auth.cinaseek.si` and Passkey RP ID remains
  `cinaseek.si`. See the [cutover sequence](../workers/auth-api/DEPLOYMENT.md#production-domain-migration).

## Release order

The central `.github/workflows/deploy-cloudflare.yml` workflow waits for both
Delivery and Privacy Erasure remote gates before deploying Auth. It then calls
the Accounts and Admin deployment workflows. Accounts must pass its smoke
checks before the OIDC acceptance client deploys. Each frontend retains its
own concurrency group and validation steps.

## Data and rate limiting

The Auth Worker is the only deployment that owns database access. It connects to
PostgreSQL through Hyperdrive binding `374f6da17aff4c968cadd8d6aa454c22`.
Authentication limits are coordinated by `RateLimitDurableObject`, so limits do
not reset independently per Worker isolate. Query caching stays disabled for
session and authorization data to avoid serving revoked or role-stale identity
state.

Account deletion calls the separate Privacy Erasure Worker before local identity
deletion. One SQLite Durable Object owns each stable operation ID and persists
only keyed subject, target-set, and evidence digests. Missing targets, pending
targets, invalid evidence, or downstream failures return a non-success result and
leave the local account intact. An empty target list is therefore a deliberate
bootstrap state, not a successful erasure configuration.
