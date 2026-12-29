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
| `GET` | `/api/connectors?workspaceId={workspaceId}` | Session | Lists connectors in the workspace, newest first, with non-secret summaries and last-sync metadata. |
| `POST` | `/api/connectors` | Session | Body: `{ workspaceId, name, type, config }`. Validates provider settings, encrypts them at rest, and returns `201` with the connector and its non-secret summary. Duplicate names within a workspace (case-insensitive) return `409`. |
| `POST` | `/api/connectors/{connectorId}/sync` | Session | Fetches provider access data, stores it as a new analyzed snapshot, updates `lastSyncedAt`/`lastSnapshotId`, and returns `200` with `{ connector, snapshot, warnings[], summary }`. Provider failures return `502`. |
| `DELETE` | `/api/connectors/{connectorId}` | Session | Deletes the connector and its encrypted configuration; snapshots it already produced remain. Returns `204`. |
| `GET` | `/actuator/health` | Public | Returns `200` when the application and database are healthy. |

## Connectors

Connectors pull access data directly from a provider and persist the result through the same snapshot, graph, and analysis pipeline as uploads. Sync is on-demand in this release; deleting a connector never deletes its historical snapshots.

| Type | Required `config` | Optional `config` |
|---|---|---|
| `AWS_IAM` | `region`, `accessKeyId`, `secretAccessKey` | `sessionToken` (for temporary STS credentials) |
| `GITHUB_ORG` | `organization`, `token` | `baseUrl` (default `https://api.github.com`; absolute `http`/`https` URL without embedded credentials, for GitHub Enterprise Server) |

- **Requests and validation:** `name` is trimmed and limited to 60 characters; names are unique per workspace ignoring case. `config` must contain only the keys listed above with string values. Unknown types, unknown settings, missing or malformed settings return `400`.
- **Secret handling:** `config` is serialized as JSON and encrypted with AES-256-GCM keyed by `APP_ENCRYPTION_KEY` before storage. API responses never include `config`, credentials, or ciphertext; `summary` contains only safe display fields (`region` for AWS IAM; `organization`, plus `baseUrl` when it differs from the default, for GitHub).
- **Sync responses:** `snapshot.source` is `connector_aws_iam` or `connector_github_org`, the snapshot label is the connector name, and `warnings[]` carries non-fatal mapping notes from the provider (for example skipped trust principals or managed policies classified by name). `summary` matches the upload analysis summary. The new snapshot becomes eligible for the normal snapshot, graph, analysis, drift, and simulation endpoints.
- **AWS IAM mapping:** users join groups (`MEMBER_OF`); users, groups, and roles grant policies (`GRANTS`); policies grant resources as `CAN_READ`, `CAN_WRITE`, or `CAN_ADMIN` (wildcard `*` admin statements map to `CRITICAL`). Role trust policies grant `ASSUMES` to IAM users and roles in the same account; `*` and unmatched IAM principals produce warnings. Managed policies that cannot be read fall back to name-based classification (`AdministratorAccess` → `CRITICAL`, read-only → `MEDIUM`, otherwise `HIGH`) with a warning. An account with no users, groups, or roles returns `400`.
- **GitHub organization mapping:** members become `user:<login>` nodes, teams become `group:github:<org>/<slug>`, owners (when present) become a `CRITICAL` `role:github:<org>:owners` with admin access to every repository, and repositories become `resource:github:<owner>/<name>`. Team repository permissions map to `CAN_ADMIN` (admin), `CAN_WRITE` (maintain or push), or `CAN_READ` (triage or pull). Private repositories are `HIGH` sensitivity, upgraded to `CRITICAL` when a team has admin access; public repositories are `LOW`. An empty organization returns `400`.
- **Errors:** missing or foreign workspaces, connectors, and snapshots return `404` (tenant isolation); duplicate connector names return `409`; invalid input or empty provider results return `400`; provider authentication, transport, or API failures return `502` (for example `AWS IAM request failed: AccessDenied.` or `GitHub rejected the access token (401 Unauthorized).`) and leave the connector's last-sync metadata and existing snapshots unchanged.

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
