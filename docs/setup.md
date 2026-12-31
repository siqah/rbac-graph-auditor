# Setup, configuration, and testing

[Back to README](../README.md)

## Prerequisites

- Java 21+ and Maven 3.9+ (or use the bundled `./mvnw` wrapper, Maven 3.9.9)
- Node.js 20+ and npm (the Docker image uses Node 22)
- PostgreSQL 14+ (16 recommended), or Docker for the Compose stack

## Local development

1. **Create the database and role** (defaults match `application.yml`):

   ```bash
   psql -U postgres -c "CREATE ROLE rbac LOGIN PASSWORD 'rbac';"
   psql -U postgres -c "CREATE DATABASE rbac_auditor OWNER rbac;"
   ```

   Flyway applies `V1__init.sql` through `V5__workspace_roles.sql` (adding `refresh_tokens`, `connector_configs`, `audit_logs`, and workspace roles) from `backend/src/main/resources/db/migration` automatically on startup. To drop and recreate the schema, run `make reset-db` (connects as the `app` superuser by default; override `PGUSER`, `PGHOST`, or `PGDATABASE`). Existing `ADMIN`/`ANALYST` memberships are migrated to `EDITOR` by `V5`.

2. **Start the backend:**

   ```bash
   cd backend
   mvn spring-boot:run
   ```

   The API listens on `http://localhost:8080`. Health, metrics, and Prometheus run on the separate internal management port `http://localhost:8081` (`MANAGEMENT_PORT`): `/actuator/health`, `/actuator/info`, `/actuator/metrics`, and `/actuator/prometheus`. Actuator endpoints are not mapped on the API port, so only `/actuator/health` should be exposed through a reverse proxy. Local development uses the `Secure=false` cookie flag, allows the dev JWT placeholder, enables demo mode, uses a public development connector encryption key (`APP_ENCRYPTION_KEY`), and enables the background connector scheduler (first sweep after `1m`, then every `15m`; disable with `APP_SCHEDULER_ENABLED=false`). Console logs are single-line JSON (Elastic Common Schema) containing top-level `requestId` and `workspaceId` fields when available.

3. **Start the frontend** in a second terminal:

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

   The UI runs on `http://localhost:5173`. Vite proxies `/api` to `http://localhost:8080` (override with `VITE_API_PROXY_TARGET`) and `/actuator` to the management port `http://localhost:8081` (override with `VITE_MANAGEMENT_PROXY_TARGET`). If port 5173 is busy, pass `--port <n>`; the proxy strips `Origin`, so any local port works.

4. Open `http://localhost:5173` and click **Launch live demo — 60 nodes**, or register a workspace (the creator starts as `OWNER`) and upload a JSON, CSV, or text-based PDF export. Session cookies are `HttpOnly; SameSite=Strict` and are stored by the browser, not in `localStorage`. The sidebar's **Governance** section opens the Evidence pack, Audit log, and Team pages; owners can add existing registered users with `EDITOR` or `VIEWER` roles there.

## Docker Compose

```bash
cp .env.example .env   # optional; local defaults work without it
docker compose up --build
```

| Service | Image / build | Published port | Notes |
|---|---|---|---|
| `db` | `postgres:16-alpine` | `${POSTGRES_PORT:-5432}` | Named volume `pgdata`, `pg_isready` healthcheck; uses `DB_PASSWORD` when set, otherwise `POSTGRES_PASSWORD` (dev default `rbac`) |
| `backend` | `backend/Dockerfile` (Maven build → Temurin 21 JRE Alpine, non-root) | `${BACKEND_PORT:-8080}` | Waits for `db` healthy; healthcheck polls `http://localhost:8081/actuator/health` on the internal management port (`MANAGEMENT_PORT=8081`, not published); optional `.env` forwards profile toggles |
| `frontend` | `frontend/Dockerfile` (Node 22 build → nginx 1.27 Alpine) | `${FRONTEND_PORT:-3000}` | Waits for `backend` healthy; serves the SPA with security headers/CSP, proxies `/api` to `backend:8080` and only `/actuator/health` to `backend:8081`, caches hashed assets, and provides SPA history fallback |

Open `http://localhost:3000`. The frontend container healthcheck polls `/` via `wget`. The backend's management port `8081` is reachable only inside the Compose network; do not add a host port mapping for it. Scrape `/actuator/prometheus` from a monitoring container attached to the same network. For local Compose, the dev defaults (non-`prod` profile, demo enabled, `Secure=false` cookies, background connector sync enabled with a `15m` interval and `1m` initial delay, JSON console logs) still apply when `.env` is absent.

## Production profile, secrets, and TLS

Activate the `prod` profile with `SPRING_PROFILES_ACTIVE=prod`. The profile is intentionally strict and **fails fast at startup** if required secrets are missing or weak:

```bash
export SPRING_PROFILES_ACTIVE=prod
export JWT_SECRET="$(openssl rand -base64 48)"     # >= 32 bytes, no placeholder values
export DB_PASSWORD='<at least 12 characters>'       # also configure PostgreSQL with this password
export APP_ENCRYPTION_KEY="$(openssl rand -base64 32)"  # AES-256-GCM key for connector credentials
docker compose up --build
```

- `application-prod.yml` has no hardcoded JWT secret, database password, or connector encryption key fallback. `JWT_SECRET` missing/short/placeholder, `DB_PASSWORD` missing/shorter than 12 characters, or `APP_ENCRYPTION_KEY` missing/malformed/dev-default aborts startup before the API serves traffic.
- Production defaults: `APP_COOKIE_SECURE=true` (`HttpOnly; Secure; SameSite=Strict` cookies), `APP_DEMO_ENABLED=false` (demo endpoints return `403`), no direct CORS origins (`APP_CORS_ORIGINS` empty for same-origin nginx traffic), and `APP_RATE_LIMIT_TRUST_FORWARDED=false`. The background connector scheduler remains enabled unless `APP_SCHEDULER_ENABLED=false`; because it is in-process, run it on one replica or use an external scheduler that calls `POST /api/connectors/{id}/sync`.
- **Connector credentials:** keep `APP_ENCRYPTION_KEY` stable across restarts and back it up with the database; connector ciphertexts cannot be decrypted with a different key. `docker-compose.yml` passes the public development key when `APP_ENCRYPTION_KEY` is unset so local Compose works out of the box; the `prod` profile rejects that key.
- **TLS:** terminate HTTPS at an edge proxy (Caddy, Certbot + nginx, Traefik, or a cloud load balancer) and proxy to the frontend container's HTTP port; set HSTS at the edge. `frontend/nginx.conf` includes a commented TLS server block if you terminate TLS in the container instead, and `.env.example` includes a Caddy example. Expose only the proxy, not the backend port; optionally set `APP_RATE_LIMIT_TRUST_FORWARDED=true` only when the proxy overwrites `X-Forwarded-For`/`X-Real-IP`.
- **Security headers:** nginx sends `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, a restrictive `Permissions-Policy`, and a strict `Content-Security-Policy` on all responses, including cached assets.
- **Rate limiting is per-instance:** the in-memory sliding-window filter returns `429` with `Retry-After`. Use a shared store such as Redis before running multiple backend replicas.
- **Metrics and logs:** Prometheus scrapes `/actuator/prometheus` on the internal management port (`MANAGEMENT_PORT`, default `8081`). Every metric is tagged `application="rbac-graph-auditor"`, with JVM, HTTP, and datasource metrics exported through Micrometer. Logs are single-line ECS JSON on stdout with top-level `requestId` and `workspaceId` MDC fields; override `logging.structured.format.console` if you need plain text locally. Ship logs to your aggregator from the container output and never publish the management port; nginx proxies only `/actuator/health`.

## Make targets

| Target | Action |
|---|---|
| `make test` | Run backend JUnit tests and frontend typecheck + Vitest tests |
| `make test-backend` | Run backend JUnit tests (H2 in-memory) |
| `make test-frontend` | Run frontend typecheck and Vitest/React Testing Library tests |
| `make build` | Backend and frontend tests + frontend production build |
| `make dev-backend` | Run `mvn spring-boot:run` on `:8080` with management on `:8081` (requires local PostgreSQL) |
| `make dev-frontend` | Run `npm run dev` on `:5173` (proxies `/api` to `:8080` and `/actuator` to `:8081`) |
| `make up` / `make down` / `make logs` | Manage the Docker Compose stack (`docker compose up --build -d`) |
| `make reset-db` | Drop and recreate the `public` schema so Flyway re-runs on the next boot |

## Environment variables

Local defaults are documented in [`.env.example`](../.env.example); the `prod` profile overrides the relevant values with fail-fast requirements.

| Variable | Default | Used by | Purpose |
|---|---|---|---|
| `POSTGRES_DB` | `rbac_auditor` | Compose `db` | Database name |
| `POSTGRES_USER` | `rbac` | Compose `db` | Database role |
| `POSTGRES_PASSWORD` | `rbac` | Compose `db` | Local development database password |
| `DB_PASSWORD` | unset (Compose falls back to `POSTGRES_PASSWORD` / `rbac`) | Backend `prod`, Compose `db` | **Required in `prod`**, minimum 12 characters; also used as the Compose database password when set |
| `POSTGRES_PORT` | `5432` | Compose | Host port for PostgreSQL |
| `BACKEND_PORT` | `8080` | Compose | Host port for the API |
| `FRONTEND_PORT` | `3000` | Compose | Host port for nginx |
| `SPRING_PROFILES_ACTIVE` | `default` in Compose | Backend | Set to `prod` for production hardening |
| `SPRING_DATASOURCE_URL` | `jdbc:postgresql://localhost:5432/rbac_auditor` (Compose overrides host to `db`) | Backend | JDBC URL |
| `SPRING_DATASOURCE_USERNAME` / `SPRING_DATASOURCE_PASSWORD` | `rbac` / `rbac` | Backend (non-prod) | Local database credentials |
| `SERVER_PORT` | `8080` | Backend | API port |
| `MANAGEMENT_PORT` | `8081` | Backend | Internal management/actuator port (Compose fixes it at `8081` and does not publish it); never expose publicly |
| `VITE_MANAGEMENT_PROXY_TARGET` | `http://localhost:8081` | Frontend dev/preview | Management target for the Vite `/actuator` proxy |
| `JWT_SECRET` | unset | Backend `prod` | **Required in `prod`**, minimum 32 bytes, placeholder values rejected |
| `APP_JWT_SECRET` | development placeholder | Backend (non-prod) | Local-only HS256 signing secret (short dev values are SHA-256 expanded) |
| `APP_ENCRYPTION_KEY` | dev-only base64 key (`ZGV2LW9ubHktY29ubmVjdG9yLWtleS0zMmJ5dGVzISE=`) | Backend | AES-256-GCM key for connector credentials; base64-encoded 32 bytes or 64-char hex. **Required and validated in `prod`**; generate with `openssl rand -base64 32` |
| `APP_JWT_EXPIRATION_HOURS` | `24` | Backend | Access JWT/cookie lifetime in hours |
| `APP_REFRESH_EXPIRATION_DAYS` | `7` | Backend | Rotating refresh token/cookie lifetime in days |
| `APP_COOKIE_SECURE` | `false` (`true` in `prod`) | Backend | Adds `Secure` to auth cookies; keep true behind HTTPS |
| `APP_DEMO_ENABLED` | `true` (`false` in `prod`) | Backend | Enables demo login and demo snapshot seeding |
| `APP_RATE_LIMIT_ENABLED` | `true` | Backend | Enables the sliding-window filter |
| `APP_RATE_LIMIT_TRUST_FORWARDED` | `false` | Backend | Honor `X-Forwarded-For`/`X-Real-IP` from a trusted proxy only |
| `APP_RATE_LIMIT_LOGIN` / `APP_RATE_LIMIT_LOGIN_WINDOW` | `20` / `5m` | Backend | Login limit per client IP |
| `APP_RATE_LIMIT_REGISTER` / `APP_RATE_LIMIT_REGISTER_WINDOW` | `10` / `10m` | Backend | Registration limit per client IP |
| `APP_RATE_LIMIT_DEMO` / `APP_RATE_LIMIT_DEMO_WINDOW` | `10` / `10m` | Backend | Demo route limit per client IP |
| `APP_SCHEDULER_ENABLED` | `true` | Backend | Enables the in-process background connector sync job; set `false` to rely on manual syncs or an external scheduler |
| `APP_CONNECTOR_SYNC_INTERVAL` | `15m` | Backend | Fixed delay between scheduled connector sweeps (initial delay applies before the first run) |
| `APP_CONNECTOR_SYNC_INITIAL_DELAY` | `1m` | Backend | Delay before the first scheduled connector sweep after startup |
| `APP_CORS_ORIGINS` | localhost origins (`empty` in `prod`) | Backend | Comma-separated origins allowed to make credentialed cross-origin calls |
| `VITE_API_PROXY_TARGET` | `http://localhost:8080` | Frontend dev/preview | Backend target for the Vite proxy |
| `PGHOST` / `PGUSER` / `PGDATABASE` | `localhost` / `app` / `rbac_auditor` | `make reset-db` | Local `psql` connection |

## Testing

### Backend

```bash
cd backend && ../mvnw test    # or: mvn test / make test
```

The suite contains 54 tests across 20 classes, all passing on H2 in-memory in PostgreSQL compatibility mode (`application-test.yml`: Hibernate `create-drop`, Flyway disabled, scheduler disabled except where a test overrides it with long delays and invokes the job directly, management port `0`):

| Test class | Tests | Coverage |
|---|---|---|
| `GraphAnalyzerTest` | 5 | BFS shortest escalation proofs; Tarjan SCC and self-loops; DFS blast-radius ranking and shadow admins; minimum critical-resource threshold; determinism under shuffled input |
| `PolicyIngestParsersTest` | 5 | JSON aliases and defaults; malformed input and invalid references; edge-centric CSV with quoted labels; conflicts, missing columns, and bad rows; format detection precedence including PDF |
| `PdfPolicyParserTest` | 4 | Wrapped JSON in PDF text with header/footer noise; CSV text in PDF; whitespace collapse and escape preservation; blank, invalid, and encrypted PDF rejection |
| `DemoDataFactoryTest` | 2 | 60-node dataset and drift story; demo analysis counts (130 findings, 74 critical, 121 escalation paths, 9 shadow admins, 5 critical resources) |
| `GraphDiffCalculatorTest` | 2 | Node and edge set difference by stable keys; identical graphs produce an empty diff |
| `EncryptionServiceTest` | 3 | AES-256-GCM round-trip with random IVs; tamper and wrong-key rejection; base64/hex key parsing and malformed key rejection |
| `AwsIamConnectorTest` | 6 | IAM users/groups/roles/policies/trust mapping; unreadable-policy name fallback; pagination and trust warnings; 502/400 error mapping; config validation and secret-free summaries; SDK client construction |
| `GitHubOrgConnectorTest` | 4 | Organization members/owners/teams/repos mapping; pagination until short page; 401/403/404 mapping to 502; empty-org and config validation without token leakage |
| `ApiIntegrationTest` | 2 | Demo analysis, drift, simulation, and cross-tenant isolation; registration, login, JSON/CSV/PDF upload, and demo seeding using session cookies |
| `AuthCookieIntegrationTest` | 2 | Cookie flags/paths/TTLs, token-free auth bodies, refresh rotation and replay rejection, logout revocation and cookie clearing |
| `ConnectorIntegrationTest` | 1 | Full connector lifecycle: validation, encrypted storage, duplicate 409, tenant-scoped listings/sync/delete 404s, mocked IAM sync through snapshot/analysis endpoints, 502 failure isolation, delete keeping snapshots |
| `ConnectorSchedulerIntegrationTest` | 2 | Scheduled sweep creates snapshots, compares drift against the previous connector snapshot, logs and audits new CRITICAL findings as `system`, isolates a failing connector (`connector.sync_failed`), manual syncs share drift/audit with the user actor; structured JSON logs carry each scheduled connector's `workspaceId` (and no `requestId`), manual sync logs carry both; audit endpoint enforces membership, validates `limit`, returns newest-first entries |
| `RequestIdFilterTest` | 3 | Preserves valid inbound `X-Request-Id`, generates a UUID when missing or unsafe (blank, whitespace, control characters, over 128 chars), echoes the header, and clears MDC even when the chain throws |
| `ManagementEndpointsIntegrationTest` | 2 | Management port serves `/actuator/health` (`UP`), `/actuator/metrics`, and `/actuator/prometheus` with `jvm_memory_used_bytes` and `application="rbac-graph-auditor"`; unexposed endpoints return `404`; actuator paths are absent from the public API port |
| `StructuredLoggingIntegrationTest` | 1 | Single-line ECS JSON logs expose top-level `requestId` and `workspaceId`, omit `workspaceId` on unauthenticated/workspace-free requests, sanitize unsafe inbound request IDs, and leave no MDC residue between requests |
| `WorkspaceRolesIntegrationTest` | 1 | Member add/update/remove rules and error statuses (`400`/`403`/`404`/`409`), last-owner protection, VIEWER read/simulate with write denial, EDITOR snapshot/demo/connector writes with member-management denial, OWNER member management, cross-tenant `404`s |
| `EvidenceIntegrationTest` | 1 | JSON evidence report metadata and viewer access, tenant isolation, CSV filename/headers/quoting/one row per finding/proof paths, zero-finding header-only CSV, CSV audit entry with JSON reads unaudited |
| `RateLimitAndDemoGateIntegrationTest` | 2 | Per-IP `429` with `Retry-After` on login/register/demo, independent client windows, `403` demo gate and workspace demo seeding block |
| `SecretsValidationTest` | 5 | Strong JWT secret rejects missing/short/placeholder values; dev placeholder still works locally; `DB_PASSWORD` minimum length; encryption key rejects missing/malformed/dev-default values |
| `ProductionProfileIntegrationTest` | 1 | Boots with `prod` profile and env secrets; verifies secure cookies, demo disabled, strong JWT signing |

### Frontend

```bash
cd frontend
npm test                      # Vitest + React Testing Library (jsdom)
npm run test:watch            # Vitest watch mode
npm run typecheck             # tsc --noEmit
npm run build                 # tsc --noEmit && vite build
```

Frontend tests live beside the code they cover (`src/**/*.test.ts[x]`) with shared setup in `src/test/setup.ts` and fixtures/helpers in `src/test/`. The suite contains 14 tests across 5 files covering role permission helpers, `AppShell` role-gated navigation and upload actions, `TeamPage` read-only viewer state, owner validation/submission and removal confirmation, `AuditPage` ledger rendering/empty state/limit refetch, and `EvidencePage` report/proof-path rendering, CSV export success/failure, and snapshot prerequisites. Vitest uses `restoreMocks: true` and CSS is disabled in jsdom.

The production build succeeds and emits a chunk-size advisory for the single bundle (approximately 655 kB minified / 189 kB gzipped).

### Observability verification

- `curl -s http://localhost:8081/actuator/health` returns `{"status":"UP"}` with details hidden; `curl -s http://localhost:8081/actuator/prometheus | head` returns Prometheus text metrics including `jvm_memory_used_bytes{application="rbac-graph-auditor",...}`.
- `curl -i http://localhost:8080/actuator/health` and `:8081` is not published by Compose; only nginx proxies `/actuator/health` to `backend:8081`. Through nginx, `/actuator/metrics` and `/actuator/prometheus` are not proxied and the SPA fallback applies.
- Backend stdout logs are single-line JSON. Send `curl -H 'X-Request-Id: trace-123' http://localhost:8080/api/auth/config` and confirm the response echoes `X-Request-Id: trace-123`, the completion log line has top-level `"requestId":"trace-123"`, and a workspace-scoped request such as `GET /api/workspaces/{id}/audit-logs` adds top-level `"workspaceId"` after authorization. Unsafe inbound IDs (spaces, newlines, over 128 chars) are replaced with a generated UUID.
- MDC context is cleared after every request (including failures), so subsequent requests never inherit a previous `requestId` or `workspaceId`.

### Continuous integration

`.github/workflows/ci.yml` runs on pushes to `main` and pull requests with three jobs:

| Job | Steps |
|---|---|
| `backend` | Java 21 (Temurin), Maven cache, `../mvnw -B test` from `backend/`, uploads Surefire reports on failure |
| `frontend` | Node 22, npm cache, `npm ci`, `npm run typecheck`, `npm test`, `npm run build` from `frontend/` |
| `docker` | `docker compose config --quiet`, `docker build ./backend`, `docker build ./frontend` |

The workflow imports no repository secrets; tests use H2 and mocked provider clients.

### Browser verification

Run the UI against the local stack to verify registration/login (cookies set by the API, no `rbac.auth.v1` local storage entry), demo launch, overview metrics, graph highlighting and what-if flows, findings filters, snapshot drift, JSON/CSV/PDF uploads, connector registration/validation/delete flows (and sync when provider credentials are available), and responsive layouts. For Phase 3 governance, also verify the Team page (owner adds an existing registered account, changes roles, removes a member, last-owner guard), viewer read-only UI state (hidden upload/demo/connector/member controls plus read-only notices), the Audit log page (events from ingests, syncs, member changes, and CSV exports; limit selector; JSON metadata), the Evidence pack page (active snapshot metadata, findings with proof paths, blast radius, Print view, CSV download with audit link, and print preview without chrome), Connectors drift summaries after a second sync, and snapshot-row Evidence links. When demo mode is disabled, landing/login/register/empty-state demo actions are hidden and the API returns `403` for direct demo requests.
