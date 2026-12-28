# API reference

[Back to README](../README.md)

Base URL: `http://localhost:8080`. All endpoints except authentication and health require an `Authorization: Bearer <jwt>` header.

Errors share a single JSON shape: `{ timestamp, status, error, message, path }`. Unknown resources and resources belonging to another tenant both return `404` to avoid leaking existence.

| Method | Path | Access | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Body: `{ email, password (8–100 chars), displayName?, workspaceName }`. Creates a workspace with the caller as `OWNER` and returns `201` with `{ token, user, workspaces, activeWorkspaceId }`. |
| `POST` | `/api/auth/login` | Public | Body: `{ email, password }`. Returns `200` with the same auth payload. |
| `POST` | `/api/auth/demo` | Public | No body. Creates a new isolated demo user and workspace with two seeded snapshots and returns the auth payload. |
| `GET` | `/api/auth/me` | Bearer | Returns `{ user, workspaces }` for the current token. |
| `GET` | `/api/workspaces/{workspaceId}/snapshots` | Bearer | Lists snapshots in the workspace, newest first. |
| `POST` | `/api/workspaces/{workspaceId}/snapshots` | Bearer | `multipart/form-data`: `file` (max 5 MB), `label` (max 80 chars), optional `format` (`json` or `csv`). Returns `201` with `{ snapshot, warnings[], summary }`. |
| `POST` | `/api/workspaces/{workspaceId}/snapshots/demo` | Bearer | Seeds a baseline and post-change demo snapshot pair into the workspace. Returns `201` with `{ snapshots[] }` (newest first). |
| `GET` | `/api/snapshots/{snapshotId}` | Bearer | Snapshot metadata. |
| `GET` | `/api/snapshots/{snapshotId}/graph` | Bearer | Returns `{ snapshot, nodes[], edges[] }` including persisted edge ids. |
| `GET` | `/api/snapshots/{snapshotId}/analysis` | Bearer | Returns `{ snapshot, summary, findings[], blastRadius[] }`. |
| `POST` | `/api/snapshots/{snapshotId}/simulate` | Bearer | Optional body: `{ removedEdgeIds?: number[], addedEdges?: [{ source, target, edgeType }] }`. Returns baseline and simulated summaries, resolved, introduced, and full simulated findings, and per-identity blast-radius deltas. Nothing is persisted. |
| `GET` | `/api/workspaces/{workspaceId}/drift` | Bearer | Query `?base={snapshotId}&compare={snapshotId}`. Returns added, removed, and changed nodes; added and removed edges; new and resolved findings with triggering edges; summary counts; and the persisting finding count. |
| `GET` | `/actuator/health` | Public | Returns `200` when the application and database are healthy. |

## Notes

- Drift requests reject snapshots that do not belong to the requested workspace.
- Simulation removed edges are addressed by snapshot-scoped database id; unknown edge ids, unknown endpoints, duplicate edges, and simulated graphs above 8,000 edges are rejected with `400`.
- Validation failures return `400` with a specific message; oversized multipart uploads return `413`. See [Policy ingest formats](ingest.md) for upload rules and [Security model](security.md) for authentication and tenant isolation details.
