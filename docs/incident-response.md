# Incident response plan

[Back to README](../README.md)

This plan covers security and operational incidents for a self-hosted RBAC Graph Auditor deployment: the Spring Boot API, React/nginx frontend, PostgreSQL database, connector credentials, workspace data, and evidence exports. Fill in every `[configure: ...]` placeholder for your organization before going live and keep the filled copy in your internal operations wiki.

> **Current limits that affect incident handling:** access JWTs are stateless and live for `APP_JWT_EXPIRATION_HOURS` (default 24h); there is no MFA, password-reset flow, account disable endpoint, or invite-only registration; rate limits are in-memory per instance; the audit log is append-only only at the application layer; and automated backups/alerting are not bundled with the repository. See [Security model](security.md) and the [platform limitations notes](#11-platform-limitations-during-incidents).

## 1. Objectives

- Protect the confidentiality, integrity, and availability of workspace data, credentials, and audit evidence.
- Contain the incident quickly without destroying evidence.
- Restore service from a known-good state and verify tenant isolation and audit continuity.
- Communicate clearly with affected users, leadership, and regulators where required.
- Learn from the incident and close the gaps that allowed it.

## 2. Roles and contacts

A small team can combine roles, but one person must own coordination and decisions.

| Role | Responsibilities |
|---|---|
| **Incident Commander (IC)** | Declares severity, assigns roles, runs the timeline, approves containment/recovery actions, and owns communication cadence. |
| **Operations Lead** | Investigates infrastructure, deploys rollbacks or fixes, restores backups, and verifies health. |
| **Security Lead** | Leads compromise investigations, preserves evidence, coordinates credential rotation, and assesses data impact. |
| **Communications Lead** | Drafts internal updates and customer/regulatory notices with legal/privacy. |
| **Scribe** | Records UTC timestamps, decisions, commands run, and follow-up actions in the incident log. |

Fill in the contact rota outside the repository (never commit personal phone numbers or secrets):

| Contact | Where to find it |
|---|---|
| Primary / secondary on-call | `[configure: pager/on-call schedule]` |
| Security lead / incident channel | `[configure: channel + email]` |
| Database administrator | `[configure: name + contact]` |
| Cloud/platform owner (TLS, DNS, network, secrets) | `[configure: team + contact]` |
| Legal / privacy / compliance | `[configure: contact]` |
| Communications / customer success | `[configure: contact]` |
| AWS and GitHub support (if connectors are involved) | `[configure: support plan + account IDs]` |

## 3. Severity levels

| Severity | Definition | Examples | Initial response target | Update cadence |
|---|---|---|---|---|
| **SEV1** | Total outage, confirmed or suspected cross-tenant data exposure, compromised production database/secrets, or destructive data loss. | Public admin credential leak; database modified outside the app; all workspaces inaccessible. | Immediate; IC assigned within 15 minutes | Every 30 minutes until contained, then daily |
| **SEV2** | Major function degraded or a confirmed compromise of a single account/connector with limited scope. | Stolen refresh token; leaked AWS/GitHub connector credential; all connector syncs failing; sustained 5xx errors. | Within 30 minutes | Every 1–2 hours |
| **SEV3** | Limited impact, workaround available, no evidence of data exposure. | One connector failing repeatedly; elevated login rate-limit errors; non-critical vulnerability needing a patch. | Same business day | Daily |
| **SEV4** | Minor issue or question with no material impact. | Cosmetic bug, documentation error, single failed sync that succeeds on retry. | Next business day | As needed |

When in doubt, start one severity higher; the IC can downgrade after triage.

## 4. Detection and reporting

### Signals to monitor

Configure alerting outside the repository against the internal management port (`MANAGEMENT_PORT`, default `8081`, never publicly exposed) and structured logs:

- **Availability:** `/actuator/health` failing, `http.server.requests` 5xx rate or latency spikes, container restarts, nginx 502/504 responses.
- **Database:** health `DOWN`, Hikari connection-pool metrics (`hikaricp_connections_*`), disk usage, backup job failures, unexpected database restarts.
- **Authentication abuse:** spikes in `429` responses, repeated `401`/`403` on `/api/auth/*`, unexpected refresh-token replay, new registrations from unusual networks.
- **Connector problems:** WARN logs containing `Scheduled connector sync failed`, audit entries with action `connector.sync_failed`, spikes in `502` responses from sync endpoints.
- **Security-relevant change:** WARN logs containing `New CRITICAL finding`, audit entries with action `drift.critical_findings` (these are a signal for access review, not automatically an incident).
- **Data integrity:** unexplained rows or edits in `audit_logs`, snapshots, findings, members, or connector credentials; gaps in audit expectations; alerts from database or infrastructure monitoring.
- **Deployment/supply chain:** failed CI security scans, vulnerable dependency/image alerts, unexpected registry or secret-manager access.

### How to report

- Internal: `[configure: security email / on-call channel / ticket queue]`.
- External researcher or customer: `[configure: security@your-domain]`. Acknowledge receipt, do not speculate, and escalate to the Security Lead.
- Include: UTC time, environment, affected workspace/snapshot/connector IDs, endpoint, `X-Request-Id` if available, observed behavior, and redacted log lines or screenshots. Never include passwords, session cookies, JWTs, refresh tokens, or provider credentials in a ticket or chat.

## 5. First 15 minutes checklist

- [ ] Acknowledge the report and assign an Incident Commander.
- [ ] Open an incident channel/bridge and start the incident log (template in [section 12](#12-incident-log-template)).
- [ ] Assign provisional severity and notify the required contacts.
- [ ] Record UTC start time, reporter, affected environment, and initial symptoms.
- [ ] Preserve evidence before restarting, deleting, or reconfiguring anything in a suspected security incident (see [section 6](#6-triage-and-evidence-preservation)).
- [ ] Decide immediate containment: block abusive IPs/routes at the proxy, disable demo mode, pause the scheduler, revoke refresh tokens, or rotate exposed credentials.
- [ ] Identify the last known-good deployment and whether a recent release or migration correlates with the incident.
- [ ] Send the first internal update with known facts, impact, actions in progress, and next update time.

## 6. Triage and evidence preservation

### Baseline diagnostics

Run read-only checks first and report findings to the IC:

```bash
# Container/service state and recent logs (Compose deployment)
docker compose ps
docker compose logs --since=30m backend
docker compose logs --since=30m db

# Health through the internal management port and through the public proxy
curl -fsS http://localhost:8081/actuator/health
curl -fsS http://localhost:3000/actuator/health

# Structured logs are single-line JSON; filter by requestId or workspaceId
docker compose logs backend | jq 'select(.requestId == "<request-id>")'
docker compose logs backend | jq 'select(.workspaceId == "<workspace-uuid>")'
```

Capture the deployment commit/image tag, environment configuration (names only, never values), reverse-proxy access logs, and applicable Prometheus metrics before making changes.

### Evidence to preserve

- Backend JSON logs around the incident window (they include top-level `requestId` and, after authorization, `workspaceId`).
- Reverse-proxy/edge access logs and WAF/rate-limit events.
- Relevant `audit_logs` rows (export as JSON/CSV), plus expected-vs-actual action counts.
- A database snapshot or backup taken before cleanup; if possible, clone the volume or database rather than working on the only copy.
- Affected workspace metadata: members and roles, `refresh_tokens` rows (`token_hash` only, never the plaintext token — plaintext is never stored), `connector_configs` metadata, snapshots/findings, and evidence exports.
- Timeline of commands run and who ran them.

Store evidence in `[configure: restricted incident evidence location]` and record SHA-256 hashes for exported files. Do not edit or delete `audit_logs` rows; if the database is compromised, preserve the original volume/backups so tampering can be investigated.

### Useful read-only SQL

Connect with a read-only reporting session where possible:

```sql
-- Recent audit entries for one workspace (psql: -v workspace_id=<uuid>)
SELECT created_at, action, actor_label, entity_type, entity_id, summary, metadata
FROM audit_logs
WHERE workspace_id = :'workspace_id'
ORDER BY created_at DESC
LIMIT 100;

-- Failed connector syncs and their errors
SELECT created_at, workspace_id, entity_id AS connector_id, summary, metadata->>'error' AS error
FROM audit_logs
WHERE action = 'connector.sync_failed'
ORDER BY created_at DESC
LIMIT 100;

-- Active (unrevoked, unexpired) refresh tokens per user
SELECT user_id, count(*) AS active_tokens, max(expires_at) AS latest_expiry
FROM refresh_tokens
WHERE revoked_at IS NULL AND expires_at > now()
GROUP BY user_id
ORDER BY active_tokens DESC;

-- Connector inventory and last sync state (never select config_ciphertext)
SELECT id, workspace_id, name, connector_type, last_snapshot_id, last_synced_at
FROM connector_configs
ORDER BY created_at DESC;

-- Workspace membership snapshot for impact assessment
SELECT w.id AS workspace_id, w.name, u.email, m.member_role, m.created_at
FROM workspace_members m
JOIN workspaces w ON w.id = m.workspace_id
JOIN app_users u ON u.id = m.user_id
WHERE w.id = :'workspace_id'
ORDER BY m.created_at;
```

## 7. Containment and scenario playbooks

Choose the least disruptive action that stops ongoing harm. Record every action and its time.

### 7.1 API outage, bad deployment, or database unavailable

1. Check `/actuator/health`, container state, recent backend logs, disk space, and database connectivity.
2. If a recent deployment correlates with the failure, roll back the backend/frontend to the last known-good image or commit. Flyway migrations are forward-only: only roll back the application across a migration if it is schema-compatible, otherwise restore a backup or ship a forward fix. Never delete `flyway_schema_history` or drop production tables without a verified backup.
3. If PostgreSQL is down or corrupted, stop writers to avoid partial writes (`docker compose stop backend` or scale the backend to zero), restore/fail over using the documented backup procedure, then start the backend and confirm Flyway validation succeeds.
4. Verify health, login, workspace listing, snapshot read, and audit log read before declaring recovery. Expect Hikari/metrics recovery after the database is reachable.

### 7.2 Suspected account or session compromise

Access JWTs are stateless, so revoking a refresh token does **not** immediately invalidate an already-issued access cookie. Act on both.

1. Preserve relevant access logs, `audit_logs` entries, and metadata first.
2. Revoke the affected user's refresh tokens:

   ```sql
   UPDATE refresh_tokens
   SET revoked_at = now()
   WHERE user_id = '<user-uuid>' AND revoked_at IS NULL;
   ```

3. To invalidate every live access token, rotate `JWT_SECRET`, restart the backend, and revoke all refresh tokens:

   ```sql
   UPDATE refresh_tokens SET revoked_at = now() WHERE revoked_at IS NULL;
   ```

   Everyone must sign in again; stolen refresh tokens cannot mint new access tokens after revocation.
4. Restrict or remove the account: owners can remove a member from each workspace through the UI/API (`DELETE /api/workspaces/{workspaceId}/members/{userId}`), and you can block the source IP at the reverse proxy/firewall. There is no account-disable or password-reset flow in the app yet. If a password must be changed immediately, coordinate an out-of-band password reset/rotation with the Security Lead and treat the gap as a post-incident action item.
5. Review `audit_logs` for the user's actions (ingests, connector changes, exports, member changes) and check for new workspaces, connectors, or member additions. Notify workspace owners if unauthorized changes are found.
6. Check for token/cookie leakage in browser extensions, reverse-proxy logs, support tickets, and repository/CI logs; rotate any exposed secret.

### 7.3 Leaked AWS or GitHub connector credentials

1. **Revoke and rotate the provider credential first:** deactivate the AWS access key (and any associated session token) or revoke the GitHub token. Review CloudTrail/GitHub audit logs for unauthorized calls and preserve those logs.
2. Identify the affected connector row and workspace from `connector_configs` and `audit_logs` (actions `connector.created`, `connector.synced`, `connector.sync_failed`). Never print `config_ciphertext` or decrypt secrets into tickets/logs.
3. There is no update-connector endpoint for configuration. After the provider credential is rotated, delete and recreate the connector with the new names/configuration through an `EDITOR`/`OWNER` account. Deleting a connector keeps its historical snapshots.
4. Verify no unexpected snapshots, findings, or syncs were created. Continue monitoring the provider account and the workspace audit log.

### 7.4 Exposed secrets (`JWT_SECRET`, `APP_ENCRYPTION_KEY`, `DB_PASSWORD`)

- **`JWT_SECRET` exposed:** rotate it, restart the backend, and revoke all refresh tokens (see [7.2](#72-suspected-account-or-session-compromise)). Treat previously issued access tokens as compromised until they expire; rotation immediately invalidates them.
- **`DB_PASSWORD` exposed:** rotate the PostgreSQL role password, update the secret store/deployment configuration, restart the backend, and review database connection/session logs for unauthorized access. Restrict database network exposure.
- **`APP_ENCRYPTION_KEY` exposed:** treat every stored connector credential as compromised. Rotate the provider credentials for all connectors first, rotate `APP_ENCRYPTION_KEY`, restart the backend, then delete and recreate connectors with fresh credentials. Existing ciphertext cannot be decrypted under the new key; if the old key was also used for backups, secure or rotate those backups per policy.
- Preserve the affected secret only in a sealed incident evidence store if needed for investigation; otherwise replace it. Never commit replacement secrets.

### 7.5 Suspected cross-tenant access or data exposure

Treat as **SEV1** and involve the Security Lead and legal/privacy early.

1. If an attack is ongoing and you can identify the route or source, block the source at the proxy/firewall or temporarily disable the affected feature at the edge. Avoid broad database deletion.
2. Preserve reverse-proxy logs, backend JSON logs (filter by `requestId`/`workspaceId`), audit logs, and database backups.
3. Determine which workspaces, users, snapshots, and evidence files were exposed and whether any write actions occurred. Use audit entries and access logs; unknown/foreign resource access should normally return `404`, so any successful cross-tenant response is a bug or a compromised account.
4. Rotate credentials and revoke sessions if there is any sign of compromise.
5. Patch the authorization defect, add a regression test, deploy, and verify with cross-workspace checks and existing isolation tests. Do not delete evidence.
6. Coordinate notification with legal/privacy and Communications.

### 7.6 Audit log or data tampering

1. Compare current `audit_logs`, snapshots, findings, members, and connectors with the latest backup or external SIEM copy. Look for unexpected updates/deletes, gaps, or activity outside the application.
2. Preserve a database snapshot and database/infrastructure audit logs before investigating further.
3. If tampering is confirmed, restore from a known-good backup (documenting the recovery point/RPO), rotate database and application secrets, restrict network access to PostgreSQL, and review how the database role or host was accessed.
4. Remember the audit log is append-only only at the application layer; the database role can technically update/delete rows. See [Platform limitations](#11-platform-limitations-during-incidents) for follow-up controls.

### 7.7 Connector sync failures, provider outages, or scheduler problems

1. Check `connector.sync_failed` audit entries and WARN logs for the provider, HTTP status, and error message. Confirm the failure is not a credential compromise.
2. Validate the credential/configuration at the provider, then delete and recreate the connector only if configuration must change. One failing connector is isolated and does not block others; failed syncs leave `lastSnapshotId`/`lastSyncedAt` and historical snapshots unchanged.
3. If many connectors are failing due to provider rate limits or a thundering herd, set `APP_SCHEDULER_ENABLED=false` and restart the backend to pause scheduled sweeps, then retry manually. Remember the scheduler is per instance; in multi-replica deployments keep it enabled on only one replica.
4. If a subsequent successful sync produces new `drift.critical_findings`, treat it as an access-review priority and follow the workspace's escalation process.

### 7.8 Lost `APP_ENCRYPTION_KEY`, corruption, or restore failure

- **Lost key:** stored connector ciphertexts cannot be recovered. Restore the key from your secret-manager backup/escrow if available. Otherwise delete the affected connectors (historical snapshots remain) and recreate them with fresh provider credentials under a new key.
- **Database corruption/loss:** stop the backend, preserve the damaged volume, restore the latest full backup plus WAL/PITR to a new volume, run Flyway validation, then start the backend. Record the achieved RPO/RTO and verify audit-log continuity and data integrity before reopening traffic.
- **No built-in backup job:** configure scheduled encrypted backups and PITR outside this repository. Example manual backup (Compose):

  ```bash
  docker compose exec -T db pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB" \
    > "rbac-auditor-$(date -u +%Y%m%dT%H%M%SZ).dump"
  ```

  Restore into a fresh database/volume and test the application against it. Keep backups encrypted and test a restore on a schedule.

### 7.9 Credential stuffing, login abuse, or demo abuse

1. Inspect `429` responses and backend/proxy logs for source IPs, accounts, and timing. The rate limiter is in-memory per instance and resets on restart, so block offenders at the proxy/firewall where possible.
2. Disable demo login/seeding with `APP_DEMO_ENABLED=false` and restart the backend.
3. There is no invite-only registration switch; if open registration is being abused, restrict registration at the reverse proxy or add a configuration gate before re-enabling it.
4. If an account shows successful unauthorized access, pivot to [7.2](#72-suspected-account-or-session-compromise).

## 8. Recovery and verification

Before declaring the incident resolved:

- [ ] `/actuator/health` is `UP` and error rates/latency are back to baseline.
- [ ] Smoke test: register/login or demo login, workspace list, snapshot list/analysis, evidence read, audit log list, logout/refresh.
- [ ] Confirm existing sessions behave as intended (revoked tokens rejected; forced re-login completed if secrets were rotated).
- [ ] Verify cross-workspace spot checks still return `404` and role restrictions still return `403`.
- [ ] Confirm connector credentials are valid and only expected connectors exist; watch the next scheduled sync.
- [ ] Confirm audit log continuity (expected entries present; no unexplained gaps) and evidence exports still work.
- [ ] Monitor logs, metrics, and audit entries for 24–48 hours after recovery (longer for SEV1/SEV2).
- [ ] Remove temporary containment rules only after the root cause is fixed and verified.

## 9. Communication

Use plain facts, avoid speculation, and never include secrets or exploit details before a fix is deployed.

**Internal update template:**

> **SEV[1–4] — [short title]**  
> **Status:** Investigating / Identified / Monitoring / Resolved  
> **Impact:** [what is unavailable or at risk; affected workspaces/environments]  
> **Current actions:** [containment/recovery in progress]  
> **Next update:** [UTC time]  
> **Incident Commander:** [name]

**Customer/regulator notification (only with Legal/Privacy approval):**

- What happened, when it was detected, and when it was contained.
- What data or service was affected, and what was not affected.
- Actions taken to protect users and remediate the issue.
- What customers should do (for example, sign in again after session revocation, rotate provider credentials).
- Contact point and next update time. Do not include unverified root cause or sensitive technical details.

## 10. Post-incident review

For SEV1/SEV2 (and any security incident), hold a blameless review within five business days:

1. Reconstruct the UTC timeline: detection, escalation, containment, recovery, closure.
2. State customer and business impact, including data exposure and downtime.
3. Identify root cause and contributing factors (monitoring gaps, missing permissions/tests, process gaps).
4. Record what went well and what slowed response.
5. Create action items with an owner and due date: code fixes, tests, alerting, documentation, and runbook updates.
6. Update this plan and verify backups/restores and alerts actually work. Track action items to completion.

## 11. Platform limitations during incidents

| Area | Current behavior | Incident workaround / follow-up |
|---|---|---|
| Access tokens | Stateless JWT, default 24h lifetime; logout revokes only the refresh token | Rotate `JWT_SECRET` + restart to invalidate all access tokens; shorten TTL and add revocation as a roadmap item |
| Account lifecycle | No password reset/change, MFA, SSO, account disable, or workspace deletion | Handle via owner/API operations and database intervention with Security Lead approval; prioritize lifecycle features |
| Refresh tokens | Only hashes stored; revocation is per-token via logout/refresh or SQL update | Revoke user/all rows in `refresh_tokens` during containment |
| Rate limiting | In-memory, per backend instance, resets on restart | Block abusers at edge proxy/firewall; move to shared store before scaling |
| Scheduler | In-process per instance, no distributed lock | Keep enabled on one replica or set `APP_SCHEDULER_ENABLED=false` and sync externally |
| Audit log | Append-only at app layer; no hash chain/WORM/SIEM | Restrict DB role, back up/export to immutable storage or SIEM; investigate DB access |
| Connector secrets | Single `APP_ENCRYPTION_KEY`; no automatic re-wrap rotation | Back up key separately from DB, rotate provider credentials, recreate connectors after key rotation; use KMS/envelope encryption later |
| Backups/DR | Not automated in this repo; Compose volume only | Configure scheduled backups, offsite storage, PITR, and tested restores |
| Testing | H2 in PostgreSQL mode, no browser E2E/load tests in CI | Include real-PostgreSQL and E2E checks in release readiness; validate recovery against actual deployment |
| Exposure | Compose publishes DB/backend ports for local dev; TLS is edge-configured | In production expose only the HTTPS proxy, keep `5432`/`8081` private, enable `prod` profile, Secure cookies, HSTS, DB TLS |

## 12. Incident log template

```
Incident ID: INC-YYYYMMDD-NN
Title:
Severity: SEV-
Status: Investigating | Identified | Monitoring | Resolved
Incident Commander:
Scribe:
Start (UTC):
Detected (UTC):
Resolved (UTC):

Affected environment/workspaces/snapshots/connectors:
Customer impact:
Data impact assessment (confirmed/suspected/none):

Timeline (UTC):
- HH:MM — [event/action, who performed it, result]

Evidence locations + SHA-256 hashes:
Root cause:
Containment actions:
Recovery actions:
Follow-up actions (owner / due date):
Communications sent:
Postmortem date/link:
```
