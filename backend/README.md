# Backend

Spring Boot 3.5 / Java 21 REST API for RBAC Graph Auditor. The API is cookie-authenticated, stores data in PostgreSQL, and runs on port `8080` with management endpoints on `8081`.

## Quick start

```bash
cd backend
../mvnw test          # run the full test suite (H2 in-memory)
../mvnw spring-boot:run
```

From the repository root, `make test` and `make backend` wrap the same commands. Full environment configuration is documented in [`../docs/setup.md`](../docs/setup.md).

## Package layout

Code is organized by feature first, then by layer. Each feature package uses the same subpackages where they are needed:

- `api/` — REST controller and request/response DTO records. Controllers stay thin and delegate to services.
- `domain/` — JPA entities, enums, and value types persisted or exchanged within the feature.
- `repository/` — Spring Data JPA repositories.
- `service/` — business logic, transactions, and orchestration. Authorization flows through `workspace.service.WorkspaceAccessService`.
- `provider/` — connector plugins and provider-specific helpers (only under `connector`).

```
backend/src/main/java/com/rbacauditor/
├── RbacGraphAuditorApplication.java
├── auth/           # register/login/refresh/logout, cookies, JWT sessions
├── workspace/      # workspaces, members, roles, shared access checks
├── snapshot/       # snapshot ingest, graph persistence, analysis reads
├── finding/        # persisted findings and stable content keys
├── drift/          # snapshot comparison and triggering-edge attribution
├── simulate/       # ephemeral what-if analysis
├── demo/           # deterministic demo workspace/snapshot seeding
├── evidence/       # printable evidence report and CSV export
├── audit/          # append-only workspace audit ledger
├── connector/      # connector CRUD, sync pipeline, scheduler
│   └── provider/   # SnapshotConnector plugins (AWS IAM, GitHub, test stub)
├── graph/          # pure graph analyzer and canonical graph model
├── ingest/         # JSON/CSV/PDF parsers, validation, graph assembly
├── config/         # security, JWT, rate limit, request ID, scheduling, encryption
└── common/         # API errors and shared logging context
```

Each package (and the feature root packages) has a `package-info.java` describing its purpose. `graph/` and `ingest/` are deliberately flat because they are small, cohesive engines with no persistence or HTTP dependencies.

## How a request flows

1. Servlet filters in `config/` assign request IDs, enforce rate limits, and authenticate the session cookie (`JwtAuthenticationFilter`). Authorization details are checked per workspace in `workspace/service/WorkspaceAccessService`.
2. A controller in `<feature>/api/` validates the request and calls its feature service.
3. The service applies tenant/role checks, loads or mutates domain entities through repositories, and invokes engines such as `ingest`, `graph`, or `drift/service/GraphDiffCalculator` where needed.
4. DTOs in `<feature>/api/*Dtos.java` shape the JSON response. Errors are mapped centrally by `common/GlobalExceptionHandler`.

Snapshot creation (upload or connector sync) always flows through `SnapshotService`, which parses or receives a `GraphPayload`, assembles the graph with `PolicyGraphAssembler`, persists nodes/edges, and stores analysis findings.

## Pagination

List endpoints for snapshots, workspace members, connectors, and audit logs accept `page` (zero-based, default `0`) and `size` (`1`–`200`, default `50`) query parameters and return `common.PageResponse<T>`: `{ items, page, size, totalItems, totalPages, hasNext, hasPrevious }`. Validation lives in `common/Pagination`, and invalid values return `400` through `ApiException`. Audit logs also accept the legacy `limit` parameter as an alias for `size`; `size` wins when both are supplied.

## Tests

Tests live under `backend/src/test/java/com/rbacauditor/`:

- Unit tests sit beside the layer they exercise (`graph/`, `ingest/`, `config/`, `connector/provider/`, `demo/service/`, `drift/service/`).
- End-to-end API tests live in `web/` and boot the full Spring context with `MockMvc` against H2.
- Test configuration is in `src/test/resources/application-test.yml`; schema migrations live in `src/main/resources/db/migration/`.
