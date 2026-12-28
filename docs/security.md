# Security model and scope

[Back to README](../README.md)

## Authentication

- **HttpOnly cookie sessions:** login, registration, demo login, and refresh deliver the access JWT only through `rbac_access` (`Path=/`, lifetime `APP_JWT_EXPIRATION_HOURS`, default 24 hours) and the opaque refresh token through `rbac_refresh` (`Path=/api/auth`, lifetime `APP_REFRESH_EXPIRATION_DAYS`, default 7 days). Both cookies are `HttpOnly` and `SameSite=Strict`; `Secure` is controlled by `APP_COOKIE_SECURE` (false for local HTTP development, defaults to true in the `prod` profile). Auth response bodies contain `{ user, workspaces, activeWorkspaceId }` and never include tokens.
- **Refresh rotation:** refresh tokens are 32 random bytes encoded as base64url; only their SHA-256 hashes are stored in `refresh_tokens` (Flyway `V2__refresh_tokens.sql`). `POST /api/auth/refresh` atomically revokes the presented token and issues a replacement pair; replaying a rotated, revoked, expired, or unknown token returns `401` and clears the cookies. `POST /api/auth/logout` revokes the presented refresh token and clears both cookies. Access JWTs carry a random `jti` and are signed with HS256 (jjwt 0.12.6).
- **Non-browser clients:** `Authorization: Bearer <access-token>` is still accepted as a fallback for API clients that can read the access cookie value, but the browser client never stores or sends bearer tokens.
- **Password hashing:** BCrypt (`BCryptPasswordEncoder`); registration requires passwords of 8–100 characters.
- **No default user:** `UserDetailsServiceAutoConfiguration` is excluded so Spring Security never generates or logs a default password at startup. CSRF, form login, HTTP Basic, and server sessions are disabled; state-changing cookie requests rely on `SameSite=Strict` and an explicit CORS allow-list with credentials enabled.
- **Browser storage:** no auth token is stored in `localStorage` or `sessionStorage`. The React client uses `credentials: 'include'`, removes the legacy `rbac.auth.v1` key during initialization, and retries a non-auth request once through `/api/auth/refresh` on `401` (single-flight refresh prevents consuming a rotating token twice). Only the per-workspace selected snapshot id is kept in `localStorage` (`rbac.snapshot.v1.<workspaceId>`).

## Rate limiting and demo guard

- **Sliding-window limiter:** an in-memory servlet filter runs before Spring Security for `POST /api/auth/login` (default 20 per 5 minutes), `POST /api/auth/register` (10 per 10 minutes), and demo routes (`POST /api/auth/demo`, `POST /api/workspaces/{id}/snapshots/demo`, `/api/demo/**`; 10 per 10 minutes). Exceeded limits return `429 Too Many Requests` with a `Retry-After` header and the standard JSON error body. Limits are configurable through `APP_RATE_LIMIT_*`.
- **Client identity:** buckets are keyed by client IP. `X-Forwarded-For`/`X-Real-IP` are only honored when `APP_RATE_LIMIT_TRUST_FORWARDED=true`; the bundled nginx overwrites `X-Forwarded-For` with the peer address. Leave forwarding trust disabled unless the API is unreachable directly. The limiter is per-instance; use a shared store such as Redis before scaling horizontally.
- **Demo gate:** demo workspace creation and demo snapshot seeding require `APP_DEMO_ENABLED=true`. The base development default is `true`; the `prod` profile defaults it to `false`. When disabled, those endpoints return `403` with `{"message":"Demo mode is disabled."}`, `GET /api/auth/config` exposes `{ demoEnabled }`, and the React UI hides demo actions.

## Production secrets and TLS

- **Fail-fast secrets:** the `prod` profile (`application-prod.yml`) has no hardcoded JWT secret or database password fallback. `JWT_SECRET` must be at least 32 bytes and cannot be a development placeholder; `DB_PASSWORD` must be at least 12 characters. Missing or weak values abort application startup with a clear error. Generate a JWT secret with `openssl rand -base64 48`.
- **Hardened prod defaults:** the `prod` profile enables `Secure` cookies, disables demo mode, leaves direct CORS origins empty (same-origin through nginx needs none), and does not trust forwarded headers unless `APP_RATE_LIMIT_TRUST_FORWARDED=true` is set behind a trusted proxy.
- **Security headers and CSP:** `frontend/nginx.conf` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, a restrictive `Permissions-Policy`, and a strict `Content-Security-Policy` (`default-src 'self'`, script/font/connect restricted to self, `object-src 'none'`, `frame-ancestors 'none'`, inline styles allowed for React Flow). It also hides nginx version tokens.
- **TLS termination:** terminate HTTPS at an edge proxy (Caddy, Certbot + nginx, Traefik, or a cloud load balancer) or enable the commented TLS server block in `nginx.conf`; `.env.example` documents the Caddy example and HSTS note. Set `APP_COOKIE_SECURE=true`, expose only the proxy rather than the backend port, and redirect HTTP to HTTPS at the proxy.

## Tenant isolation

- Every workspace, snapshot, drift, and simulation request resolves through `WorkspaceAccessService`, which verifies membership and returns `404` for missing or foreign resources.
- Demo login (`POST /api/auth/demo`) creates a dedicated user, workspace, membership, and seeded snapshots per call; concurrent demo sessions never share mutable data.
- Integration tests exercise cross-tenant access to confirm it is rejected.

## Request and upload protections

- **Upload limits:** 5 MB enforced at the parser, servlet multipart file limit (6 MB request ceiling), and `client_max_body_size 6m` in nginx.
- **Proxy origin handling:** the Vite dev/preview proxy and nginx `/api/` location remove the browser `Origin` header for same-origin calls, so the UI works on any local or published host/port without loosening the backend CORS allow-list. Direct cross-origin calls remain governed by `APP_CORS_ORIGINS`, and credentialed CORS only echoes explicitly allowed origins.
- **Error hygiene:** `server.error.include-message=never` and `include-stacktrace=never`; the global exception handler maps validation, ingest, upload-size, integrity, rate-limit, and not-found errors to consistent JSON responses and logs only unexpected failures.
- **Actuator exposure:** only `/actuator/health` is exposed, with details hidden.

## Scope and operational notes

- **Workspace roles:** membership is currently modeled with a single `OWNER` role; invitations and per-workspace permission tiers are not implemented.
- **What-if is ephemeral:** simulations are never persisted. Removed edges are addressed by snapshot-scoped database id, and added edges are validated against existing nodes and the 8,000-edge cap.
- **Ingest caps are intentional:** 5 MB, 2,000 nodes, and 8,000 edges keep synchronous analysis comfortably sub-second and bound resource use.
- **Frontend bundle:** Vite emits a single bundle (approximately 590 kB minified, 175 kB gzipped); route-level code splitting is the natural next optimization.
- **Demo labels:** snapshot labels are generated from the current UTC date (`prod-YYYY-MM-DD (baseline)` / `prod-YYYY-MM-DD (post-change)`), so they advance with the calendar.
- **Local defaults:** database credentials, the placeholder dev JWT secret, and open demo creation are intended for local evaluation only. The `prod` profile refuses to start with those values; use strong secrets, HTTPS, and keep nginx security headers enabled before exposing an instance publicly.
