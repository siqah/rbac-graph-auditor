# Architecture and analysis model

[Back to README](../README.md)

## System overview

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Browser (React 18 + Vite + Tailwind)                                         │
│  Landing · Auth · Overview · Graph Explorer (@xyflow/react) · Findings ·     │
│  Drift · Snapshots · Connectors   TanStack Query · Zustand · React Router ·  │
│                           session in HttpOnly cookies (no token in localStorage) │
└───────────────────────────────┬──────────────────────────────────────────────┘
                                │  /api/*  (HttpOnly cookie; Bearer fallback)
             ┌──────────────────┴───────────────────┐
             │  Vite dev proxy (5173→8080)  or      │
             │  nginx runtime (80→backend:8080)     │
             │  strips browser Origin for /api      │
             └──────────────────┬───────────────────┘
                                │
┌───────────────────────────────▼──────────────────────────────────────────────┐
│ Spring Boot 3.5 API (Java 21, cookie-authenticated)                          │
│                                                                              │
│  RateLimitFilter ── Security chain ── JwtAuthenticationFilter (HS256) ── CORS│
│                                                                              │
│  AuthController      SnapshotController      DriftController                 │
│       │                    │                       │                         │
│  AuthService         SnapshotService         DriftService                    │
│  (BCrypt, cookies,    ├─ PolicyIngestService  ├─ GraphDiffCalculator         │
│   refresh rotation,   │   ├─ JsonPolicyParser └─ triggering-edge attribution │
│   demo gate)          │   ├─ CsvPolicyParser                                 │
│  RefreshTokenService  │   └─ PolicyGraphAssembler                            │
│  AuthCookieService    ├─ GraphAnalyzer (pure Java: BFS / Tarjan / DFS)       │
│                       ├─ SimulationService (ephemeral what-if)               │
│                       └─ WorkspaceAccessService (tenant choke point)         │
│                                                                              │
│  ConnectorController ─ ConnectorService ─ SnapshotConnector plugins          │
│                         ├─ AwsIamConnector (AWS SDK v2)                      │
│                         ├─ GitHubOrgConnector (RestClient)                    │
│                         └─ EncryptionService (AES-256-GCM, APP_ENCRYPTION_KEY)│
└───────────────────────────────┬──────────────────────────────────────────────┘
                                │  JPA / Hibernate (ddl-auto=validate)
┌───────────────────────────────▼──────────────────────────────────────────────┐
│ PostgreSQL 16 (Flyway V1__init.sql, V2__refresh_tokens.sql,                  │
│                V3__connector_configs.sql)                                    │
│  app_users · workspaces · workspace_members · snapshots · graph_nodes ·      │
│  graph_edges · findings (proof path JSONB) · refresh_tokens (hashed) ·       │
│  connector_configs (encrypted settings, last-sync metadata)                  │
└──────────────────────────────────────────────────────────────────────────────┘
```

## Design principles

- **Deterministic by construction.** Nodes are indexed in `externalId` order and edges are sorted by `(source, target, edgeType)`; finding keys are content hashes, not database ids. Shuffling the input order produces identical findings, paths, and blast-radius rankings.
- **Proof, not scores.** Every finding carries its ordered proof path (nodes and edges), which the UI renders step by step.
- **Cookie-backed sessions.** Access JWTs are short-lived `HttpOnly` cookies validated in memory on every request; rotating refresh tokens are stored only as SHA-256 hashes in `refresh_tokens` and revoked on rotation or logout. Every request re-checks workspace membership.
- **Ephemeral what-if.** Simulations load the snapshot graph, modify edges in memory, re-run the full analyzer, and persist nothing.
- **Pluggable connectors, one pipeline.** Provider plugins implement `SnapshotConnector` (`type`, `validate`, `fetchSnapshot`, `publicSummary`) and emit a provider-neutral `GraphPayload`. `ConnectorService` decrypts settings at the last moment, calls the provider outside any database transaction, and persists the result through `SnapshotService.createSnapshot`; connector snapshots are indistinguishable from uploads once stored.
- **Clear client state boundaries.** Zustand manages client state: `useAuthStore` holds the session and workspace membership in memory (no auth tokens are persisted; the browser sends HttpOnly cookies, and the legacy `rbac.auth.v1` key is removed on init), while `useShellStore` holds the per-workspace active snapshot selection (persisted to `rbac.snapshot.v1.<workspaceId>`). On startup, `initAuth(queryClient)` loads public auth config and restores the session through `GET /api/auth/me`; the API client retries one `401` via `POST /api/auth/refresh` with single-flight refresh handling and clears cached server data whenever the session changes or a request fails authentication. TanStack Query owns server data, React Router owns URL state, and component-local `useState` is limited to transient UI; no React context providers are used.

## Connector pipeline

Connectors pull live access data into the same graph model used by uploads:

- **SPI:** `SnapshotConnector` defines `type()`, `validate(ConnectorConfig)`, `fetchSnapshot(ConnectorConfig)`, and `publicSummary(ConnectorConfig)`. Settings are string-only key/value maps validated per provider before storage.
- **AWS IAM (`AWS_IAM`):** `AwsIamConnector` uses AWS SDK v2 (`IamClient`, created through the injectable `IamClientFactory`) to read users, groups, roles, managed and inline policies, and role trust policies. Users map to groups (`MEMBER_OF`), identities and roles to policies (`GRANTS`), policies to resources (`CAN_READ` / `CAN_WRITE` / `CAN_ADMIN`), and same-account IAM trust principals to roles (`ASSUMES`). Unreadable managed policies are classified by name with a warning; wildcard admin statements become `CRITICAL`.
- **GitHub organization (`GITHUB_ORG`):** `GitHubOrgConnector` calls the GitHub REST API through `RestClient` with pagination (max 20 pages per collection), mapping members to users, teams to groups, owners to a critical organization-owners role, and repositories to resources with permissions translated from repository permission levels. A custom `baseUrl` supports GitHub Enterprise Server.
- **Storage and execution:** `connector_configs` stores workspace id, case-insensitive-unique name, type, one AES-256-GCM ciphertext (`v1:<base64(iv||ciphertext||tag)>`), and last-sync metadata (`last_snapshot_id` references `snapshots` with `ON DELETE SET NULL`). Sync runs the remote fetch outside a transaction, then assembles the payload with `PolicyGraphAssembler` and writes a normal snapshot; provider failures return `502` without mutating connector or snapshot state. Deleting a connector leaves snapshots intact.
- **Secrets:** only safe summary fields (region; organization and non-default base URL) leave the API. Key validation is fail-fast in the `prod` profile.

## Analysis model

All graph algorithms are implemented directly in Java (`backend/src/main/java/com/rbacauditor/graph/GraphAnalyzer.java`) without a graph library. Let **V** be the number of nodes, **E** the number of edges, and **U** the number of identities (`USER` nodes).

| Analysis | Algorithm | Complexity | Output |
|---|---|---|---|
| Shortest escalation paths | BFS from every identity with deterministic adjacency order and parent-edge reconstruction | `O(U · (V + E))` | One finding per `(identity, sensitive sink)` pair |
| Circular inheritance | Tarjan strongly connected components, including self-loops | `O(V + E)` | One finding per cyclic component with a concrete cycle path |
| Blast radius | Iterative DFS reachability from every identity | `O(U · (V + E))` | Ranked per-identity exposure by resource sensitivity |
| Shadow admins | Threshold rule over DFS reachability and BFS shortest-path trees | `O(U · (V + E))` | One finding per qualifying identity |

### Finding types

- **Escalation path (`ESCALATION_PATH`):** shortest BFS proof from a `USER` to a reachable `ROLE` or `RESOURCE` with `HIGH` or `CRITICAL` sensitivity. Policy nodes describe capabilities and are never treated as escalation endpoints. Severity is `CRITICAL` when the sink is `CRITICAL`, otherwise `HIGH`. The key hashes the source and sink external ids.
- **Circular inheritance (`CYCLE`):** every strongly connected component with more than one member, plus any single node with a self-loop, reported with an actual cycle path. Extra component members are named in the description. Severity is `CRITICAL` if any member is `CRITICAL`, else `HIGH` if any member is `HIGH`, else `MEDIUM`. The key hashes the sorted distinct member ids, so it is independent of traversal order.
- **Shadow admin (`SHADOW_ADMIN`):** an identity that reaches at least `max(2, ceil(0.6 × C))` critical resources, where `C` is the number of `CRITICAL` resources and `C ≥ 2`. Severity is `CRITICAL` when the identity reaches at least four critical resources or all of them, otherwise `HIGH`. The proof is the union of shortest paths from the identity to each reached critical resource, in deterministic resource order.
- **Blast-radius ranking:** per-identity counts of reachable resources by sensitivity, roles, and total nodes, sorted by reachable resources descending, critical resources descending, then `externalId` ascending.

### Determinism and proof integrity

- Nodes are indexed in `externalId` order and edges are sorted by `(source, target, edgeType)`; input order does not affect results.
- Finding keys are schema-prefixed SHA-256 hashes over semantic identity, never database ids, so the same finding is recognized across snapshots.
- Findings are ordered by severity, type, proof length, source id, and target id with every tie broken, making API responses and UI ordering reproducible.
- Proof paths are persisted as JSONB with each finding so historical analysis stays explainable after the source snapshot is analyzed.

### Frontend graph layout

The graph explorer layout is also custom (no Dagre or ELK): fixed semantic columns (`USER → GROUP → ROLE → POLICY → RESOURCE`), deterministic initial ordering by `externalId`, and up to 16 alternating barycentric sweeps (Sugiyama heuristic) to reduce crossings. Columns are centred vertically, and backward and same-column edges are routed as arcs using the column index map.

## Demo dataset

The live demo seeds an isolated workspace with **Northwind Logistics · Cloud IAM**, a deterministic 60-node IAM graph (14 identities, 8 groups, 11 roles, 11 policies, 16 resources, 5 of them critical) and two snapshots:

- **Baseline** (66 edges) contains a circular role-inheritance loop and no path to the break-glass IAM chain or billing write role.
- **Post-change** (68 edges) adds `group:qa → role:deployer`, `role:deployer → policy:BreakGlass`, and `role:billing_read → role:billing_write`, while removing `role:staging_ops → role:deployer`.

| Metric | Baseline | Post-change |
|---|---|---|
| Findings | 111 (54 critical / 57 high) | **130** (74 critical / 56 high) |
| Escalation paths | 101 (45 critical / 56 high) | **121** (65 critical / 56 high) |
| Circular inheritance cycles | 1 | **0** |
| Shadow admins | 9 | **9** |

- **Drift:** +3 added edges and −1 removed edge yield +20 new findings (all critical escalation paths), −1 resolved finding (the cycle), and 110 persisting findings. Each new or resolved finding is attributed to its triggering added or removed edge on the proof path.
- **What-if:** removing `role:deployer → policy:BreakGlass` reduces findings from 130 to 112 (18 resolved, 0 introduced) and changes the blast radius of 9 identities.

## Project structure

```
rbac-graph-auditor/
├── backend/                      # Spring Boot 3.5 API (Java 21)
│   ├── src/main/java/com/rbacauditor/
│   │   ├── graph/                # GraphAnalyzer (BFS, Tarjan SCC, DFS) and canonical graph model
│   │   ├── ingest/               # JSON/CSV parsers, validation, graph assembly
│   │   ├── drift/                # Snapshot diff and triggering-edge attribution
│   │   ├── simulate/             # In-memory what-if analysis
│   │   ├── snapshot/             # Snapshot and finding persistence plus API
│   │   ├── connector/            # SnapshotConnector SPI, AWS IAM and GitHub plugins, connector API
│   │   ├── auth/, workspace/, config/, common/   # Auth, tenant checks, EncryptionService, errors
│   │   └── demo/                 # Deterministic demo dataset
│   ├── src/main/resources/       # application.yml and Flyway migrations (V1–V3)
│   └── src/test/                 # Unit and integration tests
├── frontend/                     # React 18 + TypeScript + React Flow + Tailwind UI
│   └── src/
│       ├── pages/                # Landing, auth, overview, graph explorer, findings, drift, snapshots, connectors
│       ├── components/           # Shell, graph nodes/edges/inspector, proof view, UI primitives
│       └── lib/                  # API client, Zustand stores, graph layout, presentation, connector validation
├── docs/screenshots/             # Desktop and mobile captures
├── docker-compose.yml            # PostgreSQL, backend, and nginx frontend
├── Makefile
└── .env.example
```
