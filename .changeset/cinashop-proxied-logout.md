---
"@cinaauth/oauth-provider": patch
---

Keep the logout confirmation form on the account portal's origin when the OAuth provider is served through a same-path proxy. The browser can now send its host-only confirmation cookie without leaving that origin.
