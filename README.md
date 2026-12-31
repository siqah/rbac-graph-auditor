# RBAC Graph Auditor

**Deterministic privilege-path analysis for IAM and RBAC policy exports.**

RBAC Graph Auditor turns an IAM export into an auditable map of who can reach sensitive roles and resources, the exact path they take, and which single edge removal reduces the blast radius. It is designed for access reviews, cloud security engineering, and audit evidence where results must be reproducible and provable.

`Java 21` · `Spring Boot 3.5` · `PostgreSQL 16` · `Flyway` · `React 18` · `TypeScript 5.7` · `Vite 6` · `React Flow 12` · `TanStack Query 5` · `Zustand 5` · `Tailwind CSS 3`

---

## The problem

IAM and RBAC systems are directed graphs in disguise: identities inherit group membership, assume roles, attach policies, and policies grant access to resources. Effective access is transitive, so the risky paths are rarely visible by reading one policy at a time.

- **Privilege escalation:** how can an intern reach the production database through groups, roles, and policies, and what is the shortest proof?
- **Circular inheritance:** which roles assume each other, silently compounding permissions or looping policy evaluators?
- **Blast radius and shadow admins:** which identities can touch the most sensitive resources, and who has admin-level reach without an admin role?
- **Change impact and remediation:** which findings appeared or disappeared between snapshots, which edges caused them, and what happens if one edge is removed?

## The approach

1. **Ingest and normalize.** JSON, CSV, and text-based PDF exports, the demo dataset, and AWS IAM or GitHub organization connectors — synced on demand or by a background schedule — are validated and assembled into the canonical directed graph with deterministic ordering. Connector credentials are encrypted at rest with AES-256-GCM and never returned by the API.
2. **Analyze.** BFS finds shortest escalation paths, Tarjan's SCC detects circular inheritance, iterative DFS computes blast radius, and a threshold rule identifies shadow admins — all in-process, with no graph library and no LLM in the proof loop.
3. **Prove.** Every finding carries an ordered node and edge path that can be verified hop by hop.
4. **Compare and simulate.** Snapshot drift tracks findings by content-derived keys and attributes them to specific added or removed edges. Connector syncs automatically diff against the previous connector snapshot and log new critical findings. What-if simulation re-runs the analyzer on an in-memory graph and reports exact deltas without writing to the database.
5. **Isolate and govern.** Workspace-scoped multi-tenancy, `OWNER` / `EDITOR` / `VIEWER` roles, HttpOnly cookie sessions with rotating refresh tokens, an append-only audit log, and printable or CSV evidence packs keep all data within its tenant boundary and reviewable.

## Governance built in

- **Roles enforced server-side:** `OWNER`, `EDITOR`, and `VIEWER` separate read-only review from snapshot, connector, and demo writes, while reserving member management for owners. Non-members and foreign resources receive `404`; a member lacking permission receives `403`.
- **Scheduled pulls and drift:** connectors sync in the background on a fixed delay as well as on demand. Each sync compares against the connector's previous snapshot, logs new critical findings at `WARN`, and records drift in the workspace audit trail. A failing connector never blocks the others.
- **Audit ledger:** workspace creation, snapshot ingests, demo loads, connector lifecycle and sync outcomes, critical drift, member changes, and evidence exports are recorded as append-only audit entries available to every workspace member.
- **Evidence pack:** any snapshot can be rendered as a printable evidence document or exported as UTF-8 CSV — one row per finding with its proof path — for offline access reviews. CSV exports are recorded in the audit log.
- **Operations-ready:** health, Micrometer metrics, and Prometheus scrape endpoints run on an internal-only management port (`8081`); only `/actuator/health` is proxied publicly. Console logs are single-line JSON (ECS) carrying `requestId` and, after authorization, `workspaceId` from the SLF4J MDC, and inbound `X-Request-Id` values are validated and echoed. GitHub Actions CI runs backend tests, frontend typecheck/Vitest/build, Compose validation, and Docker image builds.

## Why deterministic graph analysis instead of AI

LLMs are effective at summarizing and explaining information, but access reviews require exact, repeatable evidence. A deterministic graph engine is both more trustworthy and more practical here:

| Requirement | LLM-based analysis | Deterministic graph engine |
|---|---|---|
| **Correctness** | Probabilistic reasoning cannot guarantee that a path exists, is the shortest, or that all paths were found. | Exhaustive traversals compute complete results with stated complexity bounds. |
| **Proof** | Explanations can omit, invent, or misattribute hops between an identity and a resource. | Every finding embeds the exact node and edge sequence, verifiable against the input graph. |
| **Reproducibility** | Output varies across runs, prompts, and model versions. | Canonical ordering and stable keys produce identical results for identical inputs. |
| **Snapshot diffing** | Free-text descriptions drift, making the same finding hard to track over time. | Content-hash finding keys match findings across snapshots; triggering edges are attributed precisely. |
| **Data handling** | IAM exports leave the environment unless a model is self-hosted. | Runs fully self-hosted or locally; no external calls, keys, or data egress. |
| **Cost and latency** | Token-billed, network-bound, and limited by context windows. | In-process polynomial algorithms with no per-query cost; sub-second at ingest limits. |

AI is useful around the edges of this workflow — summarizing a report, drafting remediation notes, or answering conversational questions over findings. The distinction is that this project does not ask a model to discover or prove access paths. It computes the facts and exposes the evidence, so any AI layer can sit on top of verified results rather than replace them.

## Screenshots

| | |
|---|---|
| **Overview** — summary metrics, blast-radius ranking, priority findings | **Graph explorer** — a focused finding with its proof path highlighted |
| ![Overview](docs/screenshots/overview.png) | ![Graph explorer with a finding focused](docs/screenshots/graph-focus.png) |
| **What-if simulation** — remove an edge in memory and inspect the impact | **Snapshot drift** — new and resolved findings with triggering edges |
| ![What-if simulation](docs/screenshots/graph-whatif.png) | ![Snapshot drift](docs/screenshots/drift.png) |

The interface uses a flat audit-ledger visual system: warm stone surfaces, hairline rules, ink-ranked severity, and a single accent reserved for primary actions and active state. More captures are available in [`docs/screenshots/`](docs/screenshots/).

## Quick start

**Prerequisites:** Java 21+, Maven 3.9+, Node.js 20+, npm, and PostgreSQL 14+ (16 recommended), or Docker for the Compose stack.

Local development:

1. Create the database and role:

   ```bash
   psql -U postgres -c "CREATE ROLE rbac LOGIN PASSWORD 'rbac';"
   psql -U postgres -c "CREATE DATABASE rbac_auditor OWNER rbac;"
   ```

2. Start the backend: `cd backend && mvn spring-boot:run` (API on `http://localhost:8080`, internal management port `http://localhost:8081`).
3. Start the frontend: `cd frontend && npm install && npm run dev` (UI on `http://localhost:5173`).
4. Open the UI and click **Launch live demo — 60 nodes**, or register a workspace and upload a JSON, CSV, or text-based PDF export.

Docker Compose: `cp .env.example .env && docker compose up --build` serves the stack on `http://localhost:3000`. For production, activate `SPRING_PROFILES_ACTIVE=prod` with strong `JWT_SECRET`, `DB_PASSWORD`, and `APP_ENCRYPTION_KEY` values and terminate HTTPS at a reverse proxy — see [Setup and configuration](docs/setup.md).

## Documentation

| Document | Contents |
|---|---|
| [Architecture and analysis model](docs/architecture.md) | System design, algorithms, finding rules, determinism, demo dataset, project structure |
| [API reference](docs/api.md) | REST endpoints, payloads, and error contract |
| [Policy ingest formats](docs/ingest.md) | JSON, CSV, and PDF schemas, validation, enumerations, and limits |
| [Security model](docs/security.md) | Authentication, tenant isolation, upload protections, and scope notes |
| [Incident response plan](docs/incident-response.md) | Severity levels, roles, evidence preservation, scenario playbooks, recovery, and postmortems |
| [Setup and configuration](docs/setup.md) | Environment variables, Make targets, Docker details, and testing |
