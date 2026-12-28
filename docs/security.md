# Security model and scope

[Back to README](../README.md)

## Authentication

- **Stateless JWT bearer tokens:** HS256 tokens signed with `APP_JWT_SECRET` (jjwt 0.12.6), subject set to the user id, default lifetime 24 hours (`APP_JWT_EXPIRATION_HOURS`). Secrets shorter than 32 bytes are expanded via SHA-256 to the 256-bit HS256 minimum for local development; use a long random secret in production.
- **Password hashing:** BCrypt (`BCryptPasswordEncoder`); registration requires passwords of 8–100 characters.
- **No default user:** `UserDetailsServiceAutoConfiguration` is excluded so Spring Security never generates or logs a default password at startup. CSRF, form login, HTTP Basic, and server sessions are disabled; the API is bearer-token only and CORS sets `allowCredentials(false)`.
- **Browser storage:** the JWT is stored in `localStorage` under `rbac.auth.v1`. There is no refresh-token or revocation flow.

## Tenant isolation

- Every workspace, snapshot, drift, and simulation request resolves through `WorkspaceAccessService`, which verifies membership and returns `404` for missing or foreign resources.
- Demo login (`POST /api/auth/demo`) creates a dedicated user, workspace, membership, and seeded snapshots per call; concurrent demo sessions never share mutable data.
- Integration tests exercise cross-tenant access to confirm it is rejected.

## Request and upload protections

- **Upload limits:** 5 MB enforced at the parser, servlet multipart file limit (6 MB request ceiling), and `client_max_body_size 6m` in nginx.
- **Proxy origin handling:** the Vite dev/preview proxy and nginx `/api/` location remove the browser `Origin` header for same-origin calls, so the UI works on any local or published host/port without loosening the backend CORS allow-list. Direct cross-origin calls remain governed by `APP_CORS_ORIGINS`.
- **Error hygiene:** `server.error.include-message=never` and `include-stacktrace=never`; the global exception handler maps validation, ingest, upload-size, integrity, and not-found errors to consistent JSON responses and logs only unexpected failures.
- **Actuator exposure:** only `/actuator/health` is exposed, with details hidden.

## Scope and operational notes

- **Workspace roles:** membership is currently modeled with a single `OWNER` role; invitations and per-workspace permission tiers are not implemented.
- **What-if is ephemeral:** simulations are never persisted. Removed edges are addressed by snapshot-scoped database id, and added edges are validated against existing nodes and the 8,000-edge cap.
- **Ingest caps are intentional:** 5 MB, 2,000 nodes, and 8,000 edges keep synchronous analysis comfortably sub-second and bound resource use.
- **Frontend bundle:** Vite emits a single bundle (approximately 590 kB minified, 175 kB gzipped); route-level code splitting is the natural next optimization.
- **Demo labels:** snapshot labels are generated from the current UTC date (`prod-YYYY-MM-DD (baseline)` / `prod-YYYY-MM-DD (post-change)`), so they advance with the calendar.
- **Local defaults:** database credentials, the placeholder JWT secret, and open demo creation are intended for local evaluation. Replace secrets and restrict endpoints before exposing an instance publicly.
