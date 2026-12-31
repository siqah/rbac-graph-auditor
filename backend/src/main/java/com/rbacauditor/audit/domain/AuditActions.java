package com.rbacauditor.audit.domain;

/**
 * Stable dotted action identifiers stored in {@code audit_logs.action}. Keep these
 * lowercase and namespaced by resource so UI filters and downstream exports stay stable.
 */
public final class AuditActions {

    public static final String WORKSPACE_CREATED = "workspace.created";
    public static final String SNAPSHOT_INGESTED = "snapshot.ingested";
    public static final String SNAPSHOT_DEMO_LOADED = "snapshot.demo_loaded";
    public static final String CONNECTOR_CREATED = "connector.created";
    public static final String CONNECTOR_SYNCED = "connector.synced";
    public static final String CONNECTOR_SYNC_FAILED = "connector.sync_failed";
    public static final String CONNECTOR_DELETED = "connector.deleted";
    public static final String DRIFT_CRITICAL_FINDINGS = "drift.critical_findings";
    public static final String MEMBER_ADDED = "member.added";
    public static final String MEMBER_ROLE_CHANGED = "member.role_changed";
    public static final String MEMBER_REMOVED = "member.removed";
    public static final String EVIDENCE_EXPORTED = "evidence.exported";

    private AuditActions() {
    }
}
