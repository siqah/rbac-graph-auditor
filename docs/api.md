# API reference

[Back to README](../README.md)

Base URL: `http://localhost:8080`. Login, registration, demo login, and refresh set `HttpOnly` session cookies; browser clients send them automatically with `credentials: 'include'`. Non-browser clients may send `Authorization: Bearer <access-token>` using the same access JWT. All API endpoints except the public auth routes require a valid session.

Management endpoints run on a separate internal port (`http://localhost:8081`, `MANAGEMENT_PORT`): `/actuator/health`, `/actuator/info`, `/actuator/metrics`, and `/actuator/prometheus`. They are not served on the API port; nginx proxies only `/actuator/health`.

Errors share a single JSON shape: `{ timestamp, status, error, message, path }`. Unknown resources and resources belonging to another tenant both return `404` to avoid leaking existence.

Every API request accepts an optional `X-Request-Id` header. Valid values match `[A-Za-z0-9._:-]{1,128}` after trimming; missing or unsafe values are replaced with a generated UUID. The resolved ID is echoed in the `X-Request-Id` response header and appears as the top-level `requestId` field in structured JSON logs; workspace-scoped requests additionally log `workspaceId` after authorization.

## Pagination

List endpoints return a page envelope instead of a bare array:

```json
{
  "items": [],
  "page": 0,
  "size": 50,
  "totalItems": 0,
  "totalPages": 0,
  "hasNext": false,
  "hasPrevious": false
}
```

- Query parameters are `page` (zero-based, default `0`) and `size` (default `50`, allowed range `1`–`200`).
- Invalid values (`page < 0`, `size < 1`, `size > 200`, or non-numeric strings) return `400`.
- `items` keeps each endpoint's existing ordering and entry shape.
- The paginated list endpoints are `GET /api/workspaces/{workspaceId}/snapshots`, `GET /api/workspaces/{workspaceId}/members`, `GET /api/connectors?workspaceId={workspaceId}`, and `GET /api/workspaces/{workspaceId}/audit-logs`.
- Audit logs also accept the legacy `limit` query parameter as an alias for `size`. When both are provided, `size` takes precedence; invalid `limit` values return `400`.

## Roles and access rules

Every workspace-scoped endpoint resolves membership through the workspace access service before touching data. In the table below, **Member** means any of the three workspace roles, **Editor+** means `EDITOR` or `OWNER`, and **Owner** means `OWNER` only.

| Role | Read snapshots, findings, drift, simulation, audit, evidence | Upload snapshots, load demo, register/sync/delete connectors | Add, re-role, remove members |
|---|---|---|---|
| `VIEWER` | Yes | No (`403`) | No (`403`) |
| `EDITOR` | Yes | Yes | No (`403`) |
| `OWNER` | Yes | Yes | Yes |

- The hierarchy is `OWNER > EDITOR > VIEWER`; legacy `ADMIN` and `ANALYST` memberships were migrated to `EDITOR` in `V5__workspace_roles.sql`.
- Non-members, unknown workspaces, and resources in another tenant return `404`.
- A member who lacks the required permission receives `403` with either `You need editor or owner access to perform this action.` (snapshot, demo and connector writes) or `Only workspace owners can manage members.` (member management).

| Method | Path | Access | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Body: `{ email, password (8–100 chars), displayName?, workspaceName }`. Creates a workspace with the caller as `OWNER`, sets `rbac_access` and `rbac_refresh` cookies, and returns `201` with `{ user, workspaces, activeWorkspaceId }` (no token in the body). |
| `POST` | `/api/auth/login` | Public | Body: `{ email, password }`. Sets the session cookies and returns `200` with the same session payload. |
| `POST` | `/api/auth/demo` | Public | No body. When demo mode is enabled, creates a new isolated demo user and workspace with two seeded snapshots, sets cookies, and returns the session payload. Returns `403` when `APP_DEMO_ENABLED=false`. |
| `POST` | `/api/auth/refresh` | Refresh cookie | Rotates the refresh token (the presented token is revoked), sets fresh cookies, and returns the session payload. Missing, rotated, revoked, or expired tokens return `401` and clear both cookies. |
| `POST` | `/api/auth/logout` | Refresh cookie (optional) | Revokes the presented refresh token if present and clears both cookies. Returns `204`. |
| `GET` | `/api/auth/config` | Public | Returns `{ demoEnabled }` so the UI can hide demo actions when the feature is disabled. |
| `GET` | `/api/auth/me` | Session | Returns `{ user, workspaces }` for the current session, including the caller's role in each workspace. |
| `GET` | `/api/workspaces/{workspaceId}/snapshots` | Member | Paginated (`?page=&size=`) list of snapshots in the workspace, newest first, in the page envelope. |
| `POST` | `/api/workspaces/{workspaceId}/snapshots` | Editor+ | `multipart/form-data`: `file` (max 5 MB), `label` (max 80 chars), optional `format` (`json`, `csv`, or `pdf`). PDF uploads must be text-based and contain a JSON graph or edge-centric CSV export; scanned and password-protected PDFs return `400`. Returns `201` with `{ snapshot, warnings[], summary }`; `snapshot.source` is `upload_json`, `upload_csv`, or `upload_pdf`. `VIEWER` requests return `403`. |
| `POST` | `/api/workspaces/{workspaceId}/snapshots/demo` | Editor+ | Seeds a baseline and post-change demo snapshot pair into the workspace. Returns `201` with `{ snapshots[] }` (newest first); returns `403` when demo mode is disabled or the caller lacks write access. |
| `GET` | `/api/snapshots/{snapshotId}` | Member | Snapshot metadata. |
| `GET` | `/api/snapshots/{snapshotId}/graph` | Member | Returns `{ snapshot, nodes[], edges[] }` including persisted edge ids. |
| `GET` | `/api/snapshots/{snapshotId}/analysis` | Member | Returns `{ snapshot, summary, findings[], blastRadius[] }`. |
| `POST` | `/api/snapshots/{snapshotId}/simulate` | Member | Optional body: `{ removedEdgeIds?: number[], addedEdges?: [{ source, target, edgeType }] }`. Returns baseline and simulated summaries, resolved, introduced, and full simulated findings, and per-identity blast-radius deltas. Nothing is persisted, so viewers may run simulations. |
| `GET` | `/api/snapshots/{snapshotId}/evidence` | Member | Returns the evidence report: `{ generatedAt, workspace{ id, name }, generatedBy{ userId, email, displayName, role }, snapshot, summary, findings[], blastRadius[] }`. Read-only; generating JSON evidence does not write an audit entry. |
| `GET` | `/api/snapshots/{snapshotId}/evidence.csv` | Member | Returns a UTF-8 `text/csv` attachment with one row per finding and its proof path. Records an `evidence.exported` audit entry. See [Evidence pack and CSV export](#evidence-pack-and-csv-export). |
| `GET` | `/api/workspaces/{workspaceId}/drift` | Member | Query `?base={snapshotId}&compare={snapshotId}`. Returns added, removed, and changed nodes; added and removed edges; new and resolved findings with triggering edges; summary counts; and the persisting finding count. |
| `GET` | `/api/workspaces/{workspaceId}/audit-logs` | Member | Paginated (`?page=&size=`; legacy `?limit=` alias) newest-first list of audit entries. Each item is `{ id, workspaceId, actorUserId, actorLabel, action, entityType, entityId, summary, metadata, createdAt }`. |
| `GET` | `/api/workspaces/{workspaceId}/members` | Member | Paginated (`?page=&size=`) list of workspace members in join order as `{ userId, email, displayName, role, joinedAt }`. |
| `POST` | `/api/workspaces/{workspaceId}/members` | Owner | Body: `{ email, role }` where `role` is `OWNER`, `EDITOR`, or `VIEWER`. Adds an existing registered user and returns `201` with the member. Unknown email returns `404`; an existing member returns `409`. |
| `PATCH` | `/api/workspaces/{workspaceId}/members/{userId}` | Owner | Body: `{ role }`. Returns the updated member. Setting the same role is a `200` no-op; demoting the last owner returns `409`; unknown members return `404`. |
| `DELETE` | `/api/workspaces/{workspaceId}/members/{userId}` | Owner | Removes the member and returns `204`. Removing the last owner returns `409`; unknown members return `404`. |
| `GET` | `/api/connectors?workspaceId={workspaceId}` | Member | Paginated (`?page=&size=`) list of connectors in the workspace, newest first, with non-secret summaries and last-sync metadata. |
| `POST` | `/api/connectors` | Editor+ | Body: `{ workspaceId, name, type, config }`. Validates provider settings, encrypts them at rest, and returns `201` with the connector and its non-secret summary. Duplicate names within a workspace (case-insensitive) return `409`. |
| `POST` | `/api/connectors/{connectorId}/sync` | Editor+ | Fetches provider access data, stores it as a new analyzed snapshot, updates `lastSyncedAt`/`lastSnapshotId`, and returns `200` with `{ connector, snapshot, warnings[], summary, drift }`. `drift` is `null` on a first sync, otherwise a `DriftSummary` against the connector's previous snapshot. Provider failures return `502`. |
| `DELETE` | `/api/connectors/{connectorId}` | Editor+ | Deletes the connector and its encrypted configuration; snapshots it already produced remain. Returns `204`. |
| `GET` | `/actuator/health` | Public via nginx only | Served on the internal management port (`MANAGEMENT_PORT`, default `8081`), not the API port; returns `200` with `{"status":"UP"}` when the application and database are healthy (details hidden). nginx proxies only this actuator path. |

## Member management

- Any workspace member can list members; only `OWNER` members can add, change roles, or remove members.
- Added users must already have a registered account. Adding an unknown email returns `404` (`No registered user found for <email>.`); adding an existing member returns `409` (`This user is already a member of the workspace.`). Changes to unknown members return `404` (`Workspace member not found.`).
- A workspace must keep at least one owner. Demoting or removing the last `OWNER` returns `409` (`A workspace must have at least one owner.`).
- Setting a member's existing role returns `200` without writing an audit entry. Successful changes are recorded as `member.added`, `member.role_changed` (metadata includes `previousRole` and `role`), and `member.removed`.
- Role changes take effect on subsequent requests. A member who demotes or removes themselves immediately loses the corresponding access; the UI refreshes the session after mutations.

## Connectors

Connectors pull access data directly from a provider and persist the result through the same snapshot, graph, and analysis pipeline as uploads. Sync runs on demand (`POST /api/connectors/{id}/sync`) and on a background schedule: every registered connector is pulled on a fixed delay configured by `APP_CONNECTOR_SYNC_INTERVAL` (default `15m`) after an initial delay of `APP_CONNECTOR_SYNC_INITIAL_DELAY` (default `1m`). Set `APP_SCHEDULER_ENABLED=false` to disable background pulls. Deleting a connector never deletes its historical snapshots.

| Type | Required `config` | Optional `config` |
|---|---|---|
| `AWS_IAM` | `region`, `accessKeyId`, `secretAccessKey` | `sessionToken` (for temporary STS credentials) |
| `GITHUB_ORG` | `organization`, `token` | `baseUrl` (default `https://api.github.com`; absolute `http`/`https` URL without embedded credentials, for GitHub Enterprise Server) |

- **Requests and validation:** `name` is trimmed and limited to 60 characters; names are unique per workspace ignoring case. `config` must contain only the keys listed above with string values. Unknown types, unknown settings, missing or malformed settings return `400`.
- **Secret handling:** `config` is serialized as JSON and encrypted with AES-256-GCM keyed by `APP_ENCRYPTION_KEY` before storage. API responses never include `config`, credentials, or ciphertext; `summary` contains only safe display fields (`region` for AWS IAM; `organization`, plus `baseUrl` when it differs from the default, for GitHub).
- **Sync responses and drift:** `snapshot.source` is `connector_aws_iam` or `connector_github_org`, the snapshot label is the connector name, and `warnings[]` carries non-fatal mapping notes from the provider (for example skipped trust principals or managed policies classified by name). `summary` matches the upload analysis summary. `drift` compares the new snapshot to the connector's previous `lastSnapshotId`: it is `null` when there is no previous snapshot, otherwise a flat `DriftSummary` with the same fields as `summary` in the workspace drift report (`addedNodeCount`, `removedNodeCount`, `changedNodeCount`, `addedEdgeCount`, `removedEdgeCount`, `newFindingCount`, `resolvedFindingCount`, `persistingFindingCount`, new/resolved escalation path, cycle and shadow-admin counts, and `newCriticalFindingCount`/`resolvedCriticalFindingCount`). The new snapshot becomes eligible for the normal snapshot, graph, analysis, drift, and simulation endpoints.
- **Scheduling and isolation:** manual and scheduled syncs share the same pipeline, including drift detection and audit logging. Each scheduled connector runs independently so one failing provider never blocks the rest; failures leave `lastSyncedAt`/`lastSnapshotId` and existing snapshots unchanged.
- **AWS IAM mapping:** users join groups (`MEMBER_OF`); users, groups, and roles grant policies (`GRANTS`); policies grant resources as `CAN_READ`, `CAN_WRITE`, or `CAN_ADMIN` (wildcard `*` admin statements map to `CRITICAL`). Role trust policies grant `ASSUMES` to IAM users and roles in the same account; `*` and unmatched IAM principals produce warnings. Managed policies that cannot be read fall back to name-based classification (`AdministratorAccess` → `CRITICAL`, read-only → `MEDIUM`, otherwise `HIGH`) with a warning. An account with no users, groups, or roles returns `400`.
- **GitHub organization mapping:** members become `user:<login>` nodes, teams become `group:github:<org>/<slug>`, owners (when present) become a `CRITICAL` `role:github:<org>:owners` with admin access to every repository, and repositories become `resource:github:<owner>/<name>`. Team repository permissions map to `CAN_ADMIN` (admin), `CAN_WRITE` (maintain or push), or `CAN_READ` (triage or pull). Private repositories are `HIGH` sensitivity, upgraded to `CRITICAL` when a team has admin access; public repositories are `LOW`. An empty organization returns `400`.
- **Errors:** missing or foreign workspaces, connectors, and snapshots return `404` (tenant isolation); viewers attempting writes return `403`; duplicate connector names return `409`; invalid input or empty provider results return `400`; provider authentication, transport, or API failures return `502` (for example `AWS IAM request failed: AccessDenied.` or `GitHub rejected the access token (401 Unauthorized).`) and leave the connector's last-sync metadata and existing snapshots unchanged.

## Audit log

Workspace activity is recorded in the append-only `audit_logs` table (Flyway `V4__audit_logs.sql`) and exposed newest first through `GET /api/workspaces/{workspaceId}/audit-logs` in the standard page envelope (`items[]` plus `page`, `size`, `totalItems`, `totalPages`, `hasNext`, `hasPrevious`).

- **Entry shape:** `{ id, workspaceId, actorUserId, actorLabel, action, entityType, entityId, summary, metadata, createdAt }`. `actorUserId` and `actorLabel` identify the acting user; automated entries (scheduled syncs and sync failures triggered by the scheduler) have `actorUserId: null` and `actorLabel: "system"`.
- **Actions:** `workspace.created`, `snapshot.ingested`, `snapshot.demo_loaded`, `connector.created`, `connector.synced`, `connector.sync_failed`, `connector.deleted`, `drift.critical_findings`, `member.added`, `member.role_changed`, `member.removed`, and `evidence.exported`.
- **Sync audit metadata:** `connector.synced` includes `trigger` (`manual` or `scheduled`), `connectorName`, `snapshotId`, `previousSnapshotId`, `warningCount`, `totalFindings`, `newFindingCount`, `resolvedFindingCount`, and `newCriticalFindingCount`. When a sync produces new `CRITICAL` findings, each is logged at `WARN` and a `drift.critical_findings` entry records the count and up to 25 findings (key, type, title, source and target external ids). Failed syncs record `connector.sync_failed` with the error message.
- **Immutability:** there are no update or delete endpoints for audit entries.

## Evidence pack and CSV export

- **JSON report:** `GET /api/snapshots/{snapshotId}/evidence` returns `{ generatedAt, workspace{ id, name }, generatedBy{ userId, email, displayName, role }, snapshot, summary, findings[], blastRadius[] }`. It is available to any workspace member, including `VIEWER`, and does not audit.
- **CSV export:** `GET /api/snapshots/{snapshotId}/evidence.csv` returns `text/csv; charset=UTF-8` with `Content-Disposition: attachment; filename="evidence-<slug>-<id8>.csv"`. The slug is derived from the snapshot label (lowercase ASCII alphanumerics joined by hyphens, truncated to 40 characters); if the label has no usable characters the filename is `evidence-<id8>.csv`.
- **Columns:** `workspace_id, workspace_name, snapshot_id, snapshot_label, snapshot_created_at, snapshot_source, generated_at, generated_by, finding_id, finding_key, finding_type, severity, title, source_external_id, target_external_id, path_nodes, proof_path, description`.
- **Proof paths:** `path_nodes` joins node external ids with ` -> `. `proof_path` joins hops with `; ` in the form `source (label) -[EDGE]-> target (label)`, omitting `(label)` when the label is blank or equals the external id. Rows are ordered like the findings in the report (severity, type, proof length, source, target). A snapshot with no findings produces a header-only CSV and `rowCount: 0`.
- **Audit:** every CSV export records an `evidence.exported` entry for the snapshot with metadata `format: "csv"`, `snapshotLabel`, `findingCount`, `rowCount`, and `fileName`.

## Observability endpoints

These endpoints are served only on the internal management port (`http://localhost:8081`, configurable with `MANAGEMENT_PORT`). Docker Compose sets `MANAGEMENT_PORT=8081` and does not publish the port; nginx proxies only `/actuator/health`. Do not expose metrics or Prometheus publicly.

| Method | Path | Description |
|---|---|---|
| `GET` | `/actuator/health` | Liveness/readiness aggregate with details hidden; returns `200` with `{"status":"UP"}` when healthy. |
| `GET` | `/actuator/info` | Application info endpoint. |
| `GET` | `/actuator/metrics` | Micrometer metric names (for example `jvm.memory.used`, `http.server.requests`). |
| `GET` | `/actuator/metrics/{name}` | Dimensions and measurements for a single metric. |
| `GET` | `/actuator/prometheus` | Prometheus text exposition (`text/plain`); every metric carries `application="rbac-graph-auditor"`. |

Other actuator endpoints such as `/actuator/env` are not exposed and return `404`. Backend logs are single-line ECS JSON with top-level `requestId` (all HTTP requests) and `workspaceId` (workspace-scoped requests and scheduled connector syncs) fields; MDC values are cleared after each request or job.

## Cookies and session behavior

- `rbac_access` is `HttpOnly`, `SameSite=Strict`, `Path=/`, and lives for `APP_JWT_EXPIRATION_HOURS` (default 24 hours). `rbac_refresh` is `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, and lives for `APP_REFRESH_EXPIRATION_DAYS` (default 7 days). Both set `Secure` when `APP_COOKIE_SECURE=true`, which is the default in the `prod` profile.
- Refresh tokens are single-use: every successful `/api/auth/refresh` invalidates the previous token. Clients should serialize concurrent 401 refreshes; the bundled React client shares one in-flight refresh request.
- `Authorization: Bearer <token>` remains supported for scripts and tests, using the access JWT normally carried in the `rbac_access` cookie.

## Rate limits, demo gate, and validation

- `POST /api/auth/login`, `POST /api/auth/register`, and demo routes are rate limited per client IP. Exceeding a limit returns `429 Too Many Requests` with a `Retry-After` header (seconds) and the standard error body. Defaults: login 20 per 5 minutes, register 10 per 10 minutes, demo 10 per 10 minutes.
- When demo mode is disabled (`APP_DEMO_ENABLED=false`, the `prod` default), `POST /api/auth/demo` and `POST /api/workspaces/{workspaceId}/snapshots/demo` return `403` with `{"message":"Demo mode is disabled."}`.
- Drift requests reject snapshots that do not belong to the requested workspace.
- Simulation removed edges are addressed by snapshot-scoped database id; unknown edge ids, unknown endpoints, duplicate edges, and simulated graphs above 8,000 edges are rejected with `400`.
- Validation failures return `400` with a specific message; oversized multipart uploads return `413`. See [Policy ingest formats](ingest.md) for upload rules and [Security model](security.md) for authentication, roles, and tenant isolation details.
