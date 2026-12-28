# API reference

[Back to README](../README.md)

Base URL: `http://localhost:8080`. Login, registration, demo login, and refresh set `HttpOnly` session cookies; browser clients send them automatically with `credentials: 'include'`. Non-browser clients may send `Authorization: Bearer <access-token>` using the same access JWT. All endpoints except the public auth routes and health require a valid session.

Errors share a single JSON shape: `{ timestamp, status, error, message, path }`. Unknown resources and resources belonging to another tenant both return `404` to avoid leaking existence.

| Method | Path | Access | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Body: `{ email, password (8–100 chars), displayName?, workspaceName }`. Creates a workspace with the caller as `OWNER`, sets `rbac_access` and `rbac_refresh` cookies, and returns `201` with `{ user, workspaces, activeWorkspaceId }` (no token in the body). |
| `POST` | `/api/auth/login` | Public | Body: `{ email, password }`. Sets the session cookies and returns `200` with the same session payload. |
| `POST` | `/api/auth/demo` | Public | No body. When demo mode is enabled, creates a new isolated demo user and workspace with two seeded snapshots, sets cookies, and returns the session payload. Returns `403` when `APP_DEMO_ENABLED=false`. |
| `POST` | `/api/auth/refresh` | Refresh cookie | Rotates the refresh token (the presented token is revoked), sets fresh cookies, and returns the session payload. Missing, rotated, revoked, or expired tokens return `401` and clear both cookies. |
| `POST` | `/api/auth/logout` | Refresh cookie (optional) | Revokes the presented refresh token if present and clears both cookies. Returns `204`. |
| `GET` | `/api/auth/config` | Public | Returns `{ demoEnabled }` so the UI can hide demo actions when the feature is disabled. |
| `GET` | `/api/auth/me` | Session | Returns `{ user, workspaces }` for the current session. |
| `GET` | `/api/workspaces/{workspaceId}/snapshots` | Session | Lists snapshots in the workspace, newest first. |
| `POST` | `/api/workspaces/{workspaceId}/snapshots` | Session | `multipart/form-data`: `file` (max 5 MB), `label` (max 80 chars), optional `format` (`json` or `csv`). Returns `201` with `{ snapshot, warnings[], summary }`. |
| `POST` | `/api/workspaces/{workspaceId}/snapshots/demo` | Session | Seeds a baseline and post-change demo snapshot pair into the workspace. Returns `201` with `{ snapshots[] }` (newest first); returns `403` when demo mode is disabled. |
| `GET` | `/api/snapshots/{snapshotId}` | Session | Snapshot metadata. |
| `GET` | `/api/snapshots/{snapshotId}/graph` | Session | Returns `{ snapshot, nodes[], edges[] }` including persisted edge ids. |
| `GET` | `/api/snapshots/{snapshotId}/analysis` | Session | Returns `{ snapshot, summary, findings[], blastRadius[] }`. |
| `POST` | `/api/snapshots/{snapshotId}/simulate` | Session | Optional body: `{ removedEdgeIds?: number[], addedEdges?: [{ source, target, edgeType }] }`. Returns baseline and simulated summaries, resolved, introduced, and full simulated findings, and per-identity blast-radius deltas. Nothing is persisted. |
| `GET` | `/api/workspaces/{workspaceId}/drift` | Session | Query `?base={snapshotId}&compare={snapshotId}`. Returns added, removed, and changed nodes; added and removed edges; new and resolved findings with triggering edges; summary counts; and the persisting finding count. |
| `GET` | `/actuator/health` | Public | Returns `200` when the application and database are healthy. |

## Cookies and session behavior

- `rbac_access` is `HttpOnly`, `SameSite=Strict`, `Path=/`, and lives for `APP_JWT_EXPIRATION_HOURS` (default 24 hours). `rbac_refresh` is `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, and lives for `APP_REFRESH_EXPIRATION_DAYS` (default 7 days). Both set `Secure` when `APP_COOKIE_SECURE=true`, which is the default in the `prod` profile.
- Refresh tokens are single-use: every successful `/api/auth/refresh` invalidates the previous token. Clients should serialize concurrent 401 refreshes; the bundled React client shares one in-flight refresh request.
- `Authorization: Bearer <token>` remains supported for scripts and tests, using the access JWT normally carried in the `rbac_access` cookie.

## Rate limits, demo gate, and validation

- `POST /api/auth/login`, `POST /api/auth/register`, and demo routes are rate limited per client IP. Exceeding a limit returns `429 Too Many Requests` with a `Retry-After` header (seconds) and the standard error body. Defaults: login 20 per 5 minutes, register 10 per 10 minutes, demo 10 per 10 minutes.
- When demo mode is disabled (`APP_DEMO_ENABLED=false`, the `prod` default), `POST /api/auth/demo` and `POST /api/workspaces/{workspaceId}/snapshots/demo` return `403` with `{"message":"Demo mode is disabled."}`.
- Drift requests reject snapshots that do not belong to the requested workspace.
- Simulation removed edges are addressed by snapshot-scoped database id; unknown edge ids, unknown endpoints, duplicate edges, and simulated graphs above 8,000 edges are rejected with `400`.
- Validation failures return `400` with a specific message; oversized multipart uploads return `413`. See [Policy ingest formats](ingest.md) for upload rules and [Security model](security.md) for authentication and tenant isolation details.
