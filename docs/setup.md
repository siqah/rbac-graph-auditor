# Setup, configuration, and testing

[Back to README](../README.md)

## Prerequisites

- Java 21+ and Maven 3.9+
- Node.js 20+ and npm (the Docker image uses Node 22)
- PostgreSQL 14+ (16 recommended), or Docker for the Compose stack

## Local development

1. **Create the database and role** (defaults match `application.yml`):

   ```bash
   psql -U postgres -c "CREATE ROLE rbac LOGIN PASSWORD 'rbac';"
   psql -U postgres -c "CREATE DATABASE rbac_auditor OWNER rbac;"
   ```

   Flyway applies `backend/src/main/resources/db/migration/V1__init.sql` automatically on first startup. To drop and recreate the schema, run `make reset-db` (connects as the `app` superuser by default; override `PGUSER`, `PGHOST`, or `PGDATABASE`).

2. **Start the backend:**

   ```bash
   cd backend
   mvn spring-boot:run
   ```

   The API listens on `http://localhost:8080`; health is at `http://localhost:8080/actuator/health`.

3. **Start the frontend** in a second terminal:

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

   The UI runs on `http://localhost:5173`. Vite proxies `/api` and `/actuator` to `http://localhost:8080` (override with `VITE_API_PROXY_TARGET`). If port 5173 is busy, pass `--port <n>`; the proxy strips `Origin`, so any local port works.

4. Open `http://localhost:5173` and click **Launch live demo — 60 nodes**, or register a workspace and upload a JSON/CSV export.

## Docker Compose

```bash
cp .env.example .env   # optional; defaults work for local evaluation
docker compose up --build
```

| Service | Image / build | Published port | Notes |
|---|---|---|---|
| `db` | `postgres:16-alpine` | `${POSTGRES_PORT:-5432}` | Named volume `pgdata`, `pg_isready` healthcheck |
| `backend` | `backend/Dockerfile` (Maven build → Temurin 21 JRE Alpine, non-root) | `${BACKEND_PORT:-8080}` | Waits for `db` healthy; `/actuator/health` healthcheck |
| `frontend` | `frontend/Dockerfile` (Node 22 build → nginx 1.27 Alpine) | `${FRONTEND_PORT:-3000}` | Waits for `backend` healthy; serves the SPA, proxies `/api` and `/actuator/health` to `backend:8080`, caches hashed assets, and provides SPA history fallback |

Open `http://localhost:3000`. The frontend container healthcheck polls `/` via `wget`.

## Make targets

| Target | Action |
|---|---|
| `make test` | Run backend JUnit tests (H2 in-memory) |
| `make build` | Backend tests + frontend typecheck and production build |
| `make dev-backend` | Run `mvn spring-boot:run` on `:8080` (requires local PostgreSQL) |
| `make dev-frontend` | Run `npm run dev` on `:5173` |
| `make up` / `make down` / `make logs` | Manage the Docker Compose stack (`docker compose up --build -d`) |
| `make reset-db` | Drop and recreate the `public` schema so Flyway re-runs on the next boot |

## Environment variables

All variables have local defaults; [`.env.example`](../.env.example) documents the complete set.

| Variable | Default | Used by | Purpose |
|---|---|---|---|
| `POSTGRES_DB` | `rbac_auditor` | Compose `db` | Database name |
| `POSTGRES_USER` | `rbac` | Compose `db` | Database role |
| `POSTGRES_PASSWORD` | `rbac` | Compose `db` | Database password |
| `POSTGRES_PORT` | `5432` | Compose | Host port for PostgreSQL |
| `BACKEND_PORT` | `8080` | Compose | Host port for the API |
| `FRONTEND_PORT` | `3000` | Compose | Host port for nginx |
| `SPRING_DATASOURCE_URL` | `jdbc:postgresql://localhost:5432/rbac_auditor` (Compose overrides host to `db`) | Backend | JDBC URL |
| `SPRING_DATASOURCE_USERNAME` / `SPRING_DATASOURCE_PASSWORD` | `rbac` / `rbac` | Backend | Database credentials |
| `SERVER_PORT` | `8080` | Backend | API port |
| `APP_JWT_SECRET` | development placeholder | Backend | HS256 signing secret; must be at least 32 bytes in production |
| `APP_JWT_EXPIRATION_HOURS` | `24` | Backend | Token lifetime in hours |
| `APP_CORS_ORIGINS` | `http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173` | Backend | Comma-separated origins allowed to call the API directly |
| `VITE_API_PROXY_TARGET` | `http://localhost:8080` | Frontend dev/preview | Backend target for the Vite proxy |
| `PGHOST` / `PGUSER` / `PGDATABASE` | `localhost` / `app` / `rbac_auditor` | `make reset-db` | Local `psql` connection |

## Testing

### Backend

```bash
cd backend && mvn test        # or: make test
```

The suite contains 16 tests across 5 classes, all passing on H2 in-memory in PostgreSQL compatibility mode (`application-test.yml`: Hibernate `create-drop`, Flyway disabled):

| Test class | Tests | Coverage |
|---|---|---|
| `GraphAnalyzerTest` | 5 | BFS shortest escalation proofs; Tarjan SCC and self-loops; DFS blast-radius ranking and shadow admins; minimum critical-resource threshold; determinism under shuffled input |
| `PolicyIngestParsersTest` | 5 | JSON aliases and defaults; malformed input and invalid references; edge-centric CSV with quoted labels; conflicts, missing columns, and bad rows; format detection precedence |
| `DemoDataFactoryTest` | 2 | 60-node dataset and drift story; demo analysis counts (130 findings, 74 critical, 121 escalation paths, 9 shadow admins, 5 critical resources) |
| `GraphDiffCalculatorTest` | 2 | Node and edge set difference by stable keys; identical graphs produce an empty diff |
| `ApiIntegrationTest` | 2 | Demo analysis, drift, simulation, and cross-tenant isolation; registration, login, JSON/CSV upload, and demo seeding |

### Frontend

```bash
cd frontend
npm run typecheck             # tsc --noEmit
npm run build                 # tsc --noEmit && vite build
```

The production build succeeds and emits a chunk-size advisory for the single bundle (approximately 590 kB minified / 175 kB gzipped).

### Browser verification

The running stack was exercised end-to-end with Playwright across authentication, demo login, overview metrics, graph highlighting and what-if flows, findings filters, snapshot drift, JSON/CSV uploads, mobile viewports, and session persistence. The only expected console errors were intentional `400` and `401` responses for invalid input and bad credentials.
