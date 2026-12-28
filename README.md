# RBAC Graph Auditor

**Continuous access control & RBAC graph analysis** — upload an IAM export, get deterministic proof of who can reach what, why circular inheritance hides access, and which single edge removal collapses the blast radius.

A Java 21 / Spring Boot 3.5 backend runs custom graph algorithms (no graph library, no LLM in the proof loop) over PostgreSQL. A React 18 / TypeScript / React Flow frontend presents the results as an **audit ledger**: warm stone paper, hairline rules, ink-ranked severity, and one burnt-orange accent reserved for primary actions and active state.

`Java 21` · `Spring Boot 3.5` · `PostgreSQL 16` · `Flyway` · `React 18` · `TypeScript 5.7` · `Vite 6` · `React Flow 12` · `TanStack Query 5` · `Zustand 5` · `Tailwind CSS 3`

---

## Table of contents

- [Screenshots](#screenshots)
- [The demo dataset](#the-demo-dataset)
- [What the app does](#what-the-app-does)
- [Architecture](#architecture)
- [Algorithms and complexity](#algorithms-and-complexity)
- [Drift and what-if semantics](#drift-and-what-if-semantics)
- [Data model](#data-model)
- [API reference](#api-reference)
- [Policy ingest formats](#policy-ingest-formats)
- [Security and multi-tenancy](#security-and-multi-tenancy)
- [Design system: the audit ledger](#design-system-the-audit-ledger)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Testing and verification](#testing-and-verification)
- [Project structure](#project-structure)
- [Limitations and notes](#limitations-and-notes)

---

## Screenshots

Fresh captures of the running stack (demo workspace, `prod-2026-12-28 (post-change)`). Desktop captures are 1440×900; mobile captures are 390×844.

| | |
|---|---|
| **Landing page** — editorial serif hero, proof sheet, method ledger | **Overview** — stat ledger, blast-radius ranking, what-if entry point |
| ![Landing page](docs/screenshots/landing.png) | ![Overview](docs/screenshots/overview.png) |
| **Graph explorer** — a finding focused: only the proof path stays lit | **What-if simulation** — remove an edge in memory and re-run the full analysis |
| ![Graph explorer with a finding highlighted](docs/screenshots/graph-focus.png) | ![What-if simulation in the graph explorer](docs/screenshots/graph-whatif.png) |
| **Findings** — searchable ledger of 130 findings with proof detail | **Snapshot drift** — +20 new critical paths, −1 cycle, edge attribution |
| ![Findings ledger](docs/screenshots/findings.png) | ![Snapshot drift](docs/screenshots/drift.png) |
| **Snapshots & ingest** — JSON/CSV upload, demo seeding, active snapshot | **Mobile landing** (390×844) |
| ![Snapshots and ingest](docs/screenshots/snapshots.png) | ![Mobile landing page](docs/screenshots/mobile-landing.png) |

<p>
  <img src="docs/screenshots/mobile-overview.png" alt="Mobile overview at 390×844" width="320" />
</p>

---

## The demo dataset

**Northwind Logistics · Cloud IAM** is a deterministic 60-node enterprise IAM graph seeded by `DemoDataFactory`:

- **60 nodes** — 14 identities, 8 groups, 11 roles, 11 policies, 16 resources (5 of them `CRITICAL`).
- **Two snapshots** — a baseline captured 7 days ago (66 edges) and a post-change snapshot (68 edges).

| Change between baseline and post-change | Edge | Effect |
|---|---|---|
| Removed | `role:staging_ops -[ASSUMES]→ role:deployer` | Resolves one circular inheritance loop |
| Added | `group:qa -[MEMBER_OF]→ role:deployer` | QA group reaches the deployer role directly |
| Added | `role:deployer -[GRANTS]→ policy:BreakGlass` | Deployer inherits break-glass permissions |
| Added | `role:billing_read -[ASSUMES]→ role:billing_write` | Finance read role can assume Billing Write |

| Metric | Baseline | Post-change |
|---|---|---|
| Findings | 111 (54 critical / 57 high) | **130** (74 critical / 56 high) |
| Escalation paths | 101 (45 critical / 56 high) | **121** (65 critical / 56 high) |
| Circular inheritance cycles | 1 | **0** |
| Shadow admins | 9 | **9** |
| Critical resources | 5 | 5 |

**Drift verdict:** +3 added edges / −1 removed edge → **+20 new findings** (all 20 critical escalation paths) and **−1 resolved finding** (the cycle); **110 findings persist** across both snapshots.

**What-if example:** removing `role:deployer -[GRANTS]→ policy:BreakGlass` in the post-change snapshot takes findings from **130 → 112** (−18 resolved, +0 introduced) and shrinks the blast radius of **9 identities**.

Demo snapshot labels are generated from UTC dates (`prod-YYYY-MM-DD (baseline)` / `prod-YYYY-MM-DD (post-change)`), so they roll forward with the current date. Each "Launch demo" click creates a fresh, isolated user and workspace.

---

## What the app does

| Screen | Route | Purpose |
|---|---|---|
| Landing | `/` | Method, workflow, demo dataset ledger, architecture summary; launches a live demo |
| Sign in / Register | `/login`, `/register` | JWT auth, workspace creation, or one-click isolated demo |
| Overview | `/app` | Analysis summary, blast-radius ranking, priority findings, graph composition, top findings |
| Graph explorer | `/app/graph` | Layered React Flow graph; focus a finding, node, or edge; inspect proofs; run what-if edge removal |
| Findings | `/app/findings` | Filterable/searchable findings ledger with proof-path detail and "Highlight in graph" |
| Snapshot drift | `/app/drift` | Diff any two workspace snapshots, with per-finding triggering edges |
| Snapshots | `/app/snapshots` | Upload JSON/CSV exports, validate and analyze, seed the demo, choose the active snapshot |

Cross-cutting behavior:

- **Active snapshot** drives overview, graph, findings, and top-bar selector; the selection is stored per workspace in Zustand (`rbac.snapshot.v1.<workspaceId>`), and URL/search params (`?finding=`, `?edge=`) keep views linkable.
- **Deep links** from findings or drift open the graph with the matching finding/edge selected and the rest dimmed.
- **Explicit UI states** for loading, empty, error, invalid upload, and zero-result filters.
- **Keyboard & focus** — visible `focus-visible` rings on every interactive control, labeled inputs, `aria-label`s on icon-only controls, reduced-motion support.
- **Responsive** at 390×844 with no horizontal overflow; desktop-first graph workspace collapses into tabs and drawers on small screens.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Browser (React 18 + Vite + Tailwind)                                         │
│  Landing · Auth · Overview · Graph Explorer (@xyflow/react) · Findings ·     │
│  Drift · Snapshots        TanStack Query · Zustand · React Router · JWT in   │
│                           localStorage (rbac.auth.v1)                        │
└───────────────────────────────┬──────────────────────────────────────────────┘
                                │  /api/*  (Bearer JWT)
             ┌──────────────────┴───────────────────┐
             │  Vite dev proxy (5173→8080)  or      │
             │  nginx runtime (80→backend:8080)     │
             │  strips browser Origin for /api      │
             └──────────────────┬───────────────────┘
                                │
┌───────────────────────────────▼──────────────────────────────────────────────┐
│ Spring Boot 3.5 API (Java 21, stateless)                                     │
│                                                                              │
│  Security filter chain ── JwtAuthenticationFilter (HS256) ── CORS allow-list │
│                                                                              │
│  AuthController      SnapshotController      DriftController                 │
│       │                    │                       │                         │
│  AuthService         SnapshotService         DriftService                    │
│  (BCrypt, demo seed)  ├─ PolicyIngestService  ├─ GraphDiffCalculator         │
│                       │   ├─ JsonPolicyParser └─ triggering-edge attribution │
│                       │   ├─ CsvPolicyParser                                 │
│                       │   └─ PolicyGraphAssembler                            │
│                       ├─ GraphAnalyzer (pure Java: BFS / Tarjan / DFS)       │
│                       ├─ SimulationService (ephemeral what-if)               │
│                       └─ WorkspaceAccessService (tenant choke point)         │
└───────────────────────────────┬──────────────────────────────────────────────┘
                                │  JPA / Hibernate (ddl-auto=validate)
┌───────────────────────────────▼──────────────────────────────────────────────┐
│ PostgreSQL 16 (Flyway migration V1__init.sql)                                │
│  app_users · workspaces · workspace_members · snapshots · graph_nodes ·      │
│  graph_edges · findings (proof path stored as JSONB)                         │
└──────────────────────────────────────────────────────────────────────────────┘
```

Design principles:

- **Clear client state boundaries.** Zustand manages client state: `useAuthStore` holds the session and workspace membership (persisted to `rbac.auth.v1`), and `useShellStore` holds the per-workspace active snapshot selection (persisted to `rbac.snapshot.v1.<workspaceId>`). On startup, `initAuth(queryClient)` validates a restored session in the background and clears cached server data whenever the session changes or a request returns 401. TanStack Query owns server data, React Router owns URL state, and component-local `useState` is limited to transient UI; no React context providers are used.
- **Deterministic by construction.** Nodes are indexed in `TreeMap` order by `externalId`; edges are sorted by `(source, target, edgeType)`; finding keys are content hashes, not database ids. Shuffling the input order produces identical findings, paths, and blast-radius rankings.
- **Proof, not scores.** Every finding carries its ordered proof path (nodes + edges) that the UI renders step by step.
- **Stateless API.** No sessions, no server-side token store; every request re-checks workspace membership.
- **Ephemeral what-if.** Simulations load the snapshot graph, mutate edges in memory, re-run the full analyzer, and persist nothing.

---

## Algorithms and complexity

All graph algorithms are hand-written Java in `backend/src/main/java/com/rbacauditor/graph/GraphAnalyzer.java` — no JGraphT or other graph dependency.

Let **V** = nodes, **E** = edges, **U** = identities (`USER` nodes).

| Analysis | Algorithm | Complexity | Output |
|---|---|---|---|
| Shortest escalation paths | BFS from every identity, deterministic adjacency order, parent-edge reconstruction | `O(U · (V + E))` | One finding per `(identity, sensitive sink)` pair |
| Circular inheritance | Tarjan strongly connected components, including self-loops | `O(V + E)` | One finding per cyclic SCC with a concrete cycle path |
| Blast radius | Iterative DFS reachability from every identity | `O(U · (V + E))` | Ranked per-identity resource exposure by sensitivity |
| Shadow admins | Threshold rule over DFS reachability + BFS shortest-path trees | `O(U · (V + E))` | One finding per qualifying identity |

### Finding rules

**Escalation path (`ESCALATION_PATH`)**
- Sensitive sinks are `ROLE` or `RESOURCE` nodes with sensitivity `HIGH` or `CRITICAL`. Policy nodes describe capabilities and are never endpoints themselves.
- The BFS tree yields the shortest proof (fewest hops) from each `USER` to each reachable sink.
- Severity: `CRITICAL` when the sink is `CRITICAL`, otherwise `HIGH`.
- Key: `ESCALATION_PATH:<sha256("ESCALATION_PATH\0" + sourceExternalId + "\0" + targetExternalId)>`.

**Circular inheritance (`CYCLE`)**
- Every SCC with more than one member, plus any single node with a self-loop.
- The reported path traces an actual cycle inside the component; extra SCC members are named in the description.
- Severity: `CRITICAL` if any member is `CRITICAL`, else `HIGH` if any member is `HIGH`, else `MEDIUM`.
- Key: `CYCLE:<sha256("CYCLE\0" + sorted distinct member ids joined by \0)>` — stable regardless of traversal order.

**Shadow admin (`SHADOW_ADMIN`)**
- Let `C` be the count of `CRITICAL` resources. No shadow-admin findings exist when `C < 2`.
- Threshold: `max(2, ceil(0.6 · C))` critical resources reachable. (Demo: `C = 5` → threshold 3.)
- Severity: `CRITICAL` when the identity reaches at least 4 critical resources **or** all critical resources; otherwise `HIGH`.
- The proof path is the union of BFS shortest paths from the identity to each reachable critical resource, in deterministic resource order.
- Key: `SHADOW_ADMIN:<sha256("SHADOW_ADMIN\0" + sourceExternalId)>`.

**Blast-radius ranking**
- For each `USER`, DFS counts reachable resources by sensitivity, roles, and total nodes.
- Sorted by reachable resources ↓, critical resources ↓, then `externalId` ↑.

**Finding order (API and UI)** — severity rank (`CRITICAL`, `HIGH`, `MEDIUM`), then finding type (`ESCALATION_PATH`, `CYCLE`, `SHADOW_ADMIN`), then proof length, then source id, then target id. All ties are fully broken, so ordering is reproducible.

### Graph layout

The frontend layout in `frontend/src/lib/graphLayout.ts` is also custom (no Dagre/ELK):

1. Fixed semantic columns: `USER → GROUP → ROLE → POLICY → RESOURCE`; empty columns are collapsed.
2. Deterministic initial ordering by `externalId` within each column.
3. Up to 16 alternating left-to-right / right-to-left **barycentric sweeps** (Sugiyama heuristic) sort each column by the mean position of its neighbours in the adjacent column, keeping the ordering with the fewest adjacent-column crossings.
4. Columns are centred vertically; backward and same-column edges are routed as arcs using the column index map.
5. Complexity `O(S · (V + E + C))` with `S ≤ 16`.

---

## Drift and what-if semantics

### Snapshot drift (`DriftService` + `GraphDiffCalculator`)

- **Graph diff** is pure set difference over stable keys: nodes by `externalId`; edges by the `(source, target, edgeType)` triple — never database ids. Nodes report type/sensitivity/label changes separately.
- **Finding matching** compares the hashed finding keys from both snapshots:
  - **New** — key present in compare, absent in base.
  - **Resolved** — key present in base, absent in compare.
  - **Persisting** — key present in both.
- **Triggering edges** — for each new finding, its proof-path edges are intersected with the added edges; for each resolved finding, with the removed edges. Output follows the proof-path order, so the first attribution is the earliest hop on the proof.
- The drift endpoint is scoped to a workspace and rejects snapshots that do not belong to it.

### What-if simulation (`SimulationService`)

- Request: `removedEdgeIds` (database ids scoped to the snapshot) and optional `addedEdges` (`source`, `target`, `edgeType`).
- Edges are removed/added **in memory only**; the whole `GraphAnalyzer` runs again and the response reports baseline vs simulated summary, resolved findings, introduced findings, the full simulated finding list, and per-identity blast-radius deltas sorted by largest absolute change.
- Validation: unknown edge ids, unknown endpoints, duplicate edges, and simulated graphs over 8,000 edges are rejected with `400`. Nothing is written to the database.

---

## Data model

PostgreSQL schema from `backend/src/main/resources/db/migration/V1__init.sql` (Flyway, PostgreSQL 14+):

| Table | Key columns | Notes |
|---|---|---|
| `workspaces` | `id`, `name`, `created_at` | Tenant boundary |
| `app_users` | `id`, `email` (unique), `password_hash`, `display_name` | BCrypt hash |
| `workspace_members` | `workspace_id`, `user_id`, `member_role` | Unique `(workspace_id, user_id)`; currently `OWNER` |
| `snapshots` | `id`, `workspace_id`, `label` (≤ 80), `total_nodes`, `total_edges`, `source`, `created_at` | `source` is `demo`, `upload_json`, or `upload_csv` |
| `graph_nodes` | `snapshot_id`, `external_id`, `node_type`, `sensitivity`, `label` | Unique `(snapshot_id, external_id)` |
| `graph_edges` | `snapshot_id`, `source_node_id`, `target_node_id`, `edge_type` | Unique `(snapshot_id, source, target, edge_type)` |
| `findings` | `snapshot_id`, `finding_type`, `severity`, `source_external_id`, `target_external_id`, `finding_key`, `title`, `description`, `path_json` | Unique `(snapshot_id, finding_key)`; proof path stored as JSONB |

Cascading deletes run from workspace → snapshots → nodes/edges/findings. Indexes cover edge lookups by source/target, findings by severity and type, and snapshot listing by workspace/date.

---

## API reference

Base URL: `http://localhost:8080`. All endpoints except auth and health require `Authorization: Bearer <jwt>`. Errors share one shape: `{ timestamp, status, error, message, path }`.

| Method | Path | Access | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | `{ email, password (8–100), displayName?, workspaceName }` → `201 { token, user, workspaces, activeWorkspaceId }`; creates a workspace with the caller as `OWNER` |
| `POST` | `/api/auth/login` | Public | `{ email, password }` → `200` same auth payload |
| `POST` | `/api/auth/demo` | Public | No body → `200` auth payload for a brand-new isolated demo user + workspace with two seeded snapshots |
| `GET` | `/api/auth/me` | Bearer | `{ user, workspaces }` |
| `GET` | `/api/workspaces/{workspaceId}/snapshots` | Bearer | Snapshots in the workspace, newest first |
| `POST` | `/api/workspaces/{workspaceId}/snapshots` | Bearer | `multipart/form-data`: `file` (≤ 5 MB), `label` (≤ 80 chars), optional `format=json\|csv` → `201 { snapshot, warnings[], summary }` |
| `POST` | `/api/workspaces/{workspaceId}/snapshots/demo` | Bearer | Seeds a fresh baseline + post-change pair into the workspace → `201 { snapshots[] }` (newest first) |
| `GET` | `/api/snapshots/{snapshotId}` | Bearer | Snapshot metadata |
| `GET` | `/api/snapshots/{snapshotId}/graph` | Bearer | `{ snapshot, nodes[], edges[] }` |
| `GET` | `/api/snapshots/{snapshotId}/analysis` | Bearer | `{ snapshot, summary, findings[], blastRadius[] }` |
| `POST` | `/api/snapshots/{snapshotId}/simulate` | Bearer | Body optional: `{ removedEdgeIds?: number[], addedEdges?: [{ source, target, edgeType }] }` → baseline vs simulated summary, resolved/introduced/simulated findings, blast-radius deltas. Nothing persisted |
| `GET` | `/api/workspaces/{workspaceId}/drift` | Bearer | Query `?base={snapshotId}&compare={snapshotId}` → added/removed/changed nodes, added/removed edges, new/resolved findings with triggering edges, summary counts, persisting count |
| `GET` | `/actuator/health` | Public | `200` when the app and database are healthy |

Unknown resources and resources belonging to another tenant both return `404` to avoid leaking existence.

---

## Policy ingest formats

Upload via the Snapshots page or the ingest endpoint. Format is detected from the explicit `format` hint, then filename extension, then content type. Files must be UTF-8, maximum **5 MB**.

### JSON

```json
{
  "nodes": [
    { "id": "user:alice", "type": "USER", "label": "Alice", "sensitivity": "LOW" },
    { "id": "role:admin", "type": "ROLE", "label": "Administrator", "sensitivity": "CRITICAL" },
    { "id": "resource:billing-db", "type": "RESOURCE", "label": "Billing DB", "sensitivity": "CRITICAL" }
  ],
  "edges": [
    { "source": "user:alice", "target": "role:admin", "type": "ASSUMES" },
    { "source": "role:admin", "target": "resource:billing-db", "type": "CAN_ADMIN" }
  ]
}
```

- Aliases accepted: `externalId` for `id`, `nodeType` for `type`, `from`/`to` for `source`/`target`, `edgeType` for edge `type`.
- `type` defaults to inference from the id prefix (`user:`, `group:`/`team:`, `role:`, `policy:`, `resource:`/`res:`).
- `sensitivity` defaults to `LOW`; `label` defaults to the id.

### CSV

Edge-centric with required columns `source`, `target`, `edge_type` and optional node columns `source_type`, `source_sensitivity`, `source_label`, `target_type`, `target_sensitivity`, `target_label`.

```csv
source,target,edge_type,source_label,source_sensitivity,target_label,target_sensitivity
user:alice,role:admin,ASSUMES,Alice,LOW,Administrator,CRITICAL
role:admin,resource:billing-db,CAN_ADMIN,Administrator,CRITICAL,Billing DB,CRITICAL
```

A BOM is tolerated, quoted fields are supported, conflicting node types across rows are rejected, and type inference fills gaps the same way as JSON.

### Enumerations and limits

- **Node types**: `USER`, `GROUP`, `ROLE`, `POLICY`, `RESOURCE`
- **Edge types**: `MEMBER_OF`, `ASSUMES`, `GRANTS`, `CAN_READ`, `CAN_WRITE`, `CAN_DELETE`, `CAN_ADMIN`
- **Sensitivities**: `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`
- **Limits**: 5 MB upload · 2,000 nodes · 8,000 edges · 160-char external ids (no whitespace or control characters) · 200-char labels
- **Normalization**: endpoints referenced by an edge but not declared are auto-created from their id prefix (sensitivity `LOW`) with a warning; duplicate edges are skipped with a warning; a non-inferable undeclared endpoint is an error.

Validation failures return `400` with a specific message (and `413` when the multipart ceiling is exceeded); the UI shows the error inline and never creates a snapshot.

---

## Security and multi-tenancy

- **Stateless JWT** — HS256 tokens signed with `APP_JWT_SECRET` (jjwt 0.12.6), subject = user id, default lifetime 24 hours (`APP_JWT_EXPIRATION_HOURS`). Secrets shorter than 32 bytes are stretched to a 256-bit key via SHA-256 for local development; use a long random secret in production.
- **Password hashing** — BCrypt (`BCryptPasswordEncoder`); registration requires 8–100 characters.
- **No default user** — `UserDetailsServiceAutoConfiguration` is excluded, so Spring Security never generates or logs a throwaway password at startup. CSRF, form login, HTTP Basic, and sessions are disabled; the API is bearer-token only and sets `allowCredentials(false)` on CORS.
- **Tenant isolation** — every workspace, snapshot, drift, and simulation call resolves through `WorkspaceAccessService`, which verifies membership and returns `404` for missing *or* foreign resources. Integration tests exercise cross-tenant access to confirm it is rejected.
- **Isolated demo** — `/api/auth/demo` generates a unique user, workspace, membership, and seeded snapshots per call; demo sessions never share data.
- **Upload limits** — 5 MB at the parser, 5 MB servlet multipart file limit (6 MB request), and `client_max_body_size 6m` in nginx.
- **Proxy `Origin` stripping** — the Vite dev/preview proxy and nginx `location /api/` remove the browser `Origin` header for same-origin `/api` calls, so the UI works on any published host/port without loosening the backend CORS allow-list. Direct cross-origin calls are still governed by `APP_CORS_ORIGINS`.
- **Error hygiene** — `server.error.include-message=never`, `include-stacktrace=never`; the global exception handler maps validation, ingest, upload-size, integrity, and not-found errors to consistent JSON responses and logs only unexpected failures.
- **Health endpoint** — Actuator exposes only `/actuator/health`, with details hidden.

---

## Design system: the audit ledger

The interface was audited and rebuilt around a single editorial direction: **an audit ledger**, not a SaaS dashboard.

### UI audit findings (addressed)

| Previous pattern | Audit issue | Ledger replacement |
|---|---|---|
| Green radial-gradient body background | Decorative page chrome competing with data | Flat warm-stone `canvas` (`#F2F0EA`) / `paper` (`#FAF9F6`) surfaces |
| Glow shadows and blurred colour blobs | Elevation and glow implied depth without meaning | Hairline `line` borders (`#D8D3C6`), no shadows, no blur blobs |
| Pill-shaped buttons, inputs, badges | Rounded pills read as consumer marketing | Flat 4px controls; 8px panels; square corners on marks |
| 24px cards nested inside cards | "Card inside card inside card" noise | Flat panels, hairline rules, ledger rows separated by dividers |
| Icon boxes on every stat, heading, badge, list item | Decorative icons diluted hierarchy | Zero decorative icons; section indices (`01`–`05`) and 3-letter mono codes (`USR`, `GRP`, `ROL`, `POL`, `RES`) carry structure |
| Multi-hue palette (rose / emerald / amber / violet / cyan) | Colour collisions, inaccessible contrast, no single action focus | One warm-stone neutral ramp, one warm ink ramp, one semantic accent `#B23A14` |
| Uniform typography | No hierarchy between labels, data, and display | Newsreader serif (marketing display only), Inter (UI), JetBrains Mono (ids, codes, telemetry), global `tabular-nums` |

### Tokens (`frontend/tailwind.config.js`)

| Token group | Values |
|---|---|
| Surfaces | `canvas #F2F0EA` · `paper #FAF9F6` · `raised #FFFFFF` · `mist`/`inset #E9E6DD` |
| Borders | `line #D8D3C6` · `line-strong #B8B2A3` |
| Ink ramp | `ink-950 #17150F` → `ink-900 #211F18` → `ink-800 #302D24` → `ink-700 #464136` → `ink-600 #5C5648` → `ink-500 #777164` → `ink-400 #969082` → `ink-300 #B8B2A4` → `ink-200 #D5D0C3` → `ink-100 #E7E3D9` |
| Accent (actions/active/focus only) | `accent-50 #FBF1EB` → `accent-500 #C2562A` → `accent-600 #B23A14` (primary) → `accent-700 #963110` → `accent-900 #622511` |
| Type | `sans`: Inter Variable · `serif`: Newsreader Variable · `mono`: JetBrains Mono Variable |
| Radii | 4px controls, 8px panels (`borderRadius.panel`); removed custom glow shadows, pill radius, float animations |

Semantic encoding is deliberately monochrome:

- **Severity** — ink weight plus explicit labels: `CRITICAL` is a filled `ink-950` chip, `HIGH` is an outlined ink chip, `MEDIUM` is a muted outline.
- **Node types** — a monotonic ink ramp plus a 3-letter monospace code, never colour alone.
- **Graph focus** — selected/highlighted nodes keep a 1–1.5px accent ring; unrelated nodes drop to 25% opacity; edges dim to 20% or reveal their type label.
- **Accent discipline** — `#B23A14` appears only on primary buttons, active navigation rails/tabs, focus rings, and selection; deltas and metrics stay ink-toned.
- **Accessibility** — global `:focus-visible` accent outline, explicit hover/active/disabled/loading/empty/error states, reduced-motion block, keyboard-reachable controls, and preserved accessible names asserted by the browser tests.

Fonts are self-hosted through `@fontsource-variable/*` (no external font requests).

---

## Getting started

### Prerequisites

- **Java 21+** and **Maven 3.9+**
- **Node.js 20+** (Docker image uses Node 22) and **npm**
- **PostgreSQL 14+** (16 recommended) — or Docker for the Compose stack

### Option A — local development

1. **Create the local database and role** (defaults match `application.yml`):

   ```bash
   psql -U postgres -c "CREATE ROLE rbac LOGIN PASSWORD 'rbac';"
   psql -U postgres -c "CREATE DATABASE rbac_auditor OWNER rbac;"
   ```

   Flyway applies `V1__init.sql` automatically on the first backend start. To wipe and re-run from scratch, use `make reset-db` (connects as the `app` superuser by default; override `PGUSER`, `PGHOST`, `PGDATABASE`).

2. **Start the backend**:

   ```bash
   cd backend
   mvn spring-boot:run
   ```

   API on `http://localhost:8080`, health at `http://localhost:8080/actuator/health`.

3. **Start the frontend** (second terminal):

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

   UI on `http://localhost:5173`. Vite proxies `/api` and `/actuator` to `http://localhost:8080` (override with `VITE_API_PROXY_TARGET`). If port 5173 is busy, pass `--port <n>` — the proxy strips `Origin`, so any local port works.

4. Open `http://localhost:5173` and click **Launch live demo — 60 nodes** (no signup required), or register a workspace and upload a JSON/CSV export.

### Option B — Docker Compose

```bash
cp .env.example .env   # optional; defaults work out of the box
docker compose up --build
```

| Service | Image / build | Published port | Notes |
|---|---|---|---|
| `db` | `postgres:16-alpine` | `${POSTGRES_PORT:-5432}` | Named volume `pgdata`, `pg_isready` healthcheck |
| `backend` | `backend/Dockerfile` (Maven build → Temurin 21 JRE Alpine, non-root) | `${BACKEND_PORT:-8080}` | Waits for `db` healthy; `/actuator/health` healthcheck |
| `frontend` | `frontend/Dockerfile` (Node 22 build → nginx 1.27 Alpine) | `${FRONTEND_PORT:-3000}` | Waits for `backend` healthy; nginx serves the SPA, proxies `/api` + `/actuator/health` to `backend:8080`, immutable caching for hashed assets, SPA history fallback |

Open `http://localhost:3000`. Frontend container healthcheck polls `/` via `wget`.

> **Note:** Docker Compose, the Dockerfiles, and `nginx.conf` are written and statically reviewed but were **not executed** during development because the Docker daemon was not running in that environment. The local development path above is what was used for all verification.

### Make targets

| Target | Action |
|---|---|
| `make test` | Run backend JUnit tests (H2 in-memory) |
| `make build` | Backend tests + frontend `tsc --noEmit && vite build` |
| `make dev-backend` | `mvn spring-boot:run` on `:8080` (needs local PostgreSQL) |
| `make dev-frontend` | `npm run dev` on `:5173` |
| `make up` / `make down` / `make logs` | Docker Compose stack (`docker compose up --build -d`) |
| `make reset-db` | Drop and recreate the `public` schema so Flyway re-runs on next boot |

---

## Environment variables

All variables have local defaults; `.env.example` documents the Compose/local-dev values.

| Variable | Default | Used by | Purpose |
|---|---|---|---|
| `POSTGRES_DB` | `rbac_auditor` | Compose `db` | Database name |
| `POSTGRES_USER` | `rbac` | Compose `db` | Database role |
| `POSTGRES_PASSWORD` | `rbac` | Compose `db` | Database password |
| `POSTGRES_PORT` | `5432` | Compose | Host port for Postgres |
| `BACKEND_PORT` | `8080` | Compose | Host port for the API |
| `FRONTEND_PORT` | `3000` | Compose | Host port for nginx |
| `SPRING_DATASOURCE_URL` | `jdbc:postgresql://localhost:5432/rbac_auditor` (Compose overrides host to `db`) | Backend | JDBC URL |
| `SPRING_DATASOURCE_USERNAME` / `SPRING_DATASOURCE_PASSWORD` | `rbac` / `rbac` | Backend | DB credentials |
| `SERVER_PORT` | `8080` | Backend | API port |
| `APP_JWT_SECRET` | dev-only placeholder (change in production) | Backend | HS256 signing secret; must be ≥ 32 bytes in production |
| `APP_JWT_EXPIRATION_HOURS` | `24` | Backend | Token lifetime |
| `APP_CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000` | Backend | Comma-separated allowed browser origins for direct API calls |
| `VITE_API_PROXY_TARGET` | `http://localhost:8080` | Frontend dev/preview | Backend target for the Vite proxy |
| `PGHOST` / `PGUSER` / `PGDATABASE` | `localhost` / `app` / `rbac_auditor` | `make reset-db` | Local psql connection |

---

## Testing and verification

### Backend unit and integration tests

```bash
cd backend && mvn test        # or: make test
```

**16 tests across 5 classes, all passing** on H2 in-memory in PostgreSQL compatibility mode (`application-test.yml`: Hibernate `create-drop`, Flyway disabled):

| Test class | Tests | Coverage |
|---|---|---|
| `GraphAnalyzerTest` | 5 | BFS shortest escalation proof; Tarjan SCC + self-loops; DFS blast radius ranking + shadow admins; no shadow admins below minimum critical-resource count; determinism under shuffled input |
| `PolicyIngestParsersTest` | 5 | JSON aliases/defaults/auto-created nodes; malformed JSON and invalid references; edge-centric CSV with quoted labels and metadata; CSV conflicts/missing columns/bad rows; format detection precedence |
| `DemoDataFactoryTest` | 2 | 60-node graph with the expected drift story; demo analysis matches the seeded narrative (130 findings, 74 critical, 121 paths, 9 shadow admins, 5 critical resources) |
| `GraphDiffCalculatorTest` | 2 | Node/edge set difference by stable keys; identical graphs produce an empty diff |
| `ApiIntegrationTest` | 2 | End-to-end demo flow: analysis, drift, simulation, and cross-tenant isolation; registration, login, JSON/CSV uploads, demo seeding |

### Frontend build

```bash
cd frontend
npm run typecheck   # tsc --noEmit
npm run build       # tsc --noEmit && vite build
```

Build succeeds. Vite emits a chunk-size advisory (single bundle ≈ 590 kB minified / ≈ 175 kB gzip) — expected for a React Flow bundle; see [Limitations](#limitations-and-notes).

### Browser end-to-end verification

The running stack (Vite dev server + Spring Boot + PostgreSQL) was exercised with a Playwright (Chrome) script across **10 sections and 126 checks, all passing**, with no page errors:

1. Landing → live demo → overview (stats, blast ranking, priority findings)
2. Graph finding deep link, highlight contracts (active/dimmed nodes and edges), fit controls, tabs
3. Node click → details inspector; pane click clears selection
4. Edge click → inspector → remove in what-if; simulated impact; reset restores 68 edges
5. Findings panel search/filter/select; introduced vs resolved findings
6. Drift page: snapshot swap, verdict, edge attribution, "Open compare snapshot in graph"
7. Findings page: severity/type/search filters, URL sync, empty state, "Highlight in graph"
8. Snapshots page: JSON upload, CSV upload, invalid upload rejection, demo seeding
9. Mobile viewport (390×844): zero horizontal overflow across landing and app pages, nav drawer
10. Auth: register, empty workspace, seed demo, sign out, bad password, sign in, session persistence across reload

The only console errors observed were the expected `400` (intentionally invalid JSON upload) and `401` (intentionally wrong password).

### Design & accessibility checks

- Source grep confirms no remaining decorative icon usage except `Loader2` (loading spinner) and `ArrowLeft` (back link).
- No decorative colour gradients, glow shadows, blur, or multi-hue Tailwind palette classes remain in `frontend/src`; the only gradients left in `index.css` are the neutral ink dot-grid and line-grid background patterns, and the only `box-shadow` declarations force `none` on React Flow chrome.
- Automated DOM checks confirm the React Flow E2E contract: active nodes carry `boxShadow` only when selected/highlighted; dimmed nodes use `opacity-25`; edges use `access-edge--show-tag` / `access-edge--dimmed`.
- Screenshots were captured at 1440×900 and 390×844 with zero console or page errors; there is no horizontal overflow at mobile width.

---

## Project structure

```
rbac-graph-auditor/
├── README.md
├── Makefile                        # test / build / dev / compose / reset-db tasks
├── docker-compose.yml              # db + backend + frontend with healthchecks
├── .env.example                    # documented defaults for Compose and local dev
├── .gitignore
├── docs/
│   └── screenshots/                # curated desktop + mobile captures
├── backend/
│   ├── Dockerfile                  # Maven build → Temurin 21 JRE Alpine, non-root
│   ├── pom.xml                     # Spring Boot 3.5.16, Java 21, jjwt 0.12.6, Flyway, commons-csv
│   └── src/
│       ├── main/java/com/rbacauditor/
│       │   ├── auth/               # register/login/demo/me, BCrypt, AuthService
│       │   ├── common/             # ApiError, ApiException, GlobalExceptionHandler
│       │   ├── config/             # SecurityConfig, JwtService, JwtAuthenticationFilter, CORS
│       │   ├── demo/               # DemoDataFactory (60 nodes), DemoService
│       │   ├── drift/              # DriftController/Service, GraphDiffCalculator
│       │   ├── finding/            # Finding entity, repository, stable FindingKeys
│       │   ├── graph/              # GraphAnalyzer (BFS/Tarjan/DFS), graph model enums/records
│       │   ├── ingest/             # JSON + CSV parsers, PolicyGraphAssembler, ingest service
│       │   ├── simulate/           # ephemeral what-if SimulationService
│       │   ├── snapshot/           # snapshots, nodes, edges, findings persistence + API
│       │   └── workspace/          # workspace entities + WorkspaceAccessService
│       ├── main/resources/
│       │   ├── application.yml
│       │   └── db/migration/V1__init.sql
│       └── test/java/com/rbacauditor/   # 5 test classes, 16 tests
└── frontend/
    ├── Dockerfile                  # Node 22 build → nginx 1.27 Alpine
    ├── nginx.conf                  # SPA fallback, /api proxy, asset caching, gzip
    ├── package.json                # React 18, Vite 6, Tailwind 3, React Flow 12, TanStack Query 5, Zustand 5
    ├── tailwind.config.js          # audit-ledger tokens
    ├── vite.config.ts              # dev/preview proxy with Origin stripping
    ├── index.html
    └── src/
        ├── main.tsx                # fonts (Inter, JetBrains Mono, Newsreader), QueryClient, initAuth
        ├── App.tsx                 # routes + auth guards
        ├── index.css               # flat panel/control primitives, focus ring, React Flow overrides
        ├── lib/                    # api client, Zustand auth store, shell/workspace store,
        │                           #   graphLayout, presentation, types
        ├── components/             # AppShell, AuthLayout, FindingDetail/ListItem, PathView,
        │   ├── graph/              #   SeverityDonut, NoSnapshots, Logo, ui primitives
        │   │                       #   AccessNode/Edge, GraphInspector, GraphFindingsPanel, WhatIfPanel
        └── pages/                  # Landing, Login, Register, Overview, GraphExplorer,
                                    # Findings, Drift, Snapshots
```

---

## Limitations and notes

- **Docker Compose is runtime-untested.** The Dockerfiles, `docker-compose.yml`, and `nginx.conf` are complete and statically reviewed, but the Docker daemon was unavailable during development. All verification used the local Vite + Spring Boot + PostgreSQL path.
- **Single-bundle frontend.** Vite emits a chunk-size warning (≈ 590 kB minified / ≈ 175 kB gzip). Route-level `React.lazy` splitting (notably moving React Flow out of the landing/auth bundle) is the natural next optimization.
- **What-if is ephemeral.** Simulations are computed in memory and never saved; added edges are validated against existing nodes and the 8,000-edge cap, and removed edges are addressed by snapshot-scoped database id.
- **Auth scope.** JWT is stored in `localStorage` (`rbac.auth.v1`), expires after 24 hours by default, and has no refresh-token or revocation flow. Workspace membership is modeled with a single `OWNER` role; there are no invitations or per-workspace permission tiers yet.
- **CI is not wired up.** The Playwright E2E harness and screenshot capture scripts were run locally during development and are not part of this repository; only the 16 JUnit tests and the frontend build are reproducible from the checked-in tooling.
- **Demo labels roll with the date.** `DemoService` derives snapshot labels from the current UTC date, so the demo baseline/post-change labels differ by day; the static sample inside the auth-side proof sheet and landing hero intentionally shows a fixed example (`prod-2026-12-27 (post-change)`).
- **Ingest caps are intentional.** 5 MB / 2,000 nodes / 8,000 edges keeps analysis comfortably sub-second and prevents abuse of the synchronous upload endpoint.
- **Local DB defaults are dev-only.** `rbac/rbac` credentials, the placeholder JWT secret, and permit-all demo creation are meant for local evaluation; replace secrets and restrict endpoints before any real deployment.
