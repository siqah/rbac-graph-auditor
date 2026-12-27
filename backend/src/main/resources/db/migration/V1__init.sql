-- RBAC Graph Auditor schema (PostgreSQL 14+)

CREATE TABLE workspaces (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE app_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(254) NOT NULL,
    password_hash VARCHAR(100) NOT NULL,
    display_name VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_app_users_email UNIQUE (email)
);

CREATE TABLE workspace_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    member_role VARCHAR(20) NOT NULL DEFAULT 'OWNER',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_workspace_member UNIQUE (workspace_id, user_id)
);

CREATE TABLE snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    label VARCHAR(80) NOT NULL,
    total_nodes INT NOT NULL DEFAULT 0,
    total_edges INT NOT NULL DEFAULT 0,
    source VARCHAR(40) NOT NULL DEFAULT 'upload',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE graph_nodes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    snapshot_id UUID NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
    external_id VARCHAR(160) NOT NULL,
    node_type VARCHAR(30) NOT NULL,
    sensitivity VARCHAR(20) NOT NULL DEFAULT 'LOW',
    label VARCHAR(200) NOT NULL,
    CONSTRAINT uq_graph_nodes_snapshot_external UNIQUE (snapshot_id, external_id)
);

CREATE TABLE graph_edges (
    id BIGSERIAL PRIMARY KEY,
    snapshot_id UUID NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
    source_node_id UUID NOT NULL REFERENCES graph_nodes(id) ON DELETE CASCADE,
    target_node_id UUID NOT NULL REFERENCES graph_nodes(id) ON DELETE CASCADE,
    edge_type VARCHAR(40) NOT NULL,
    CONSTRAINT uq_graph_edges_snapshot_triple UNIQUE (snapshot_id, source_node_id, target_node_id, edge_type)
);

CREATE TABLE findings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    snapshot_id UUID NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
    finding_type VARCHAR(40) NOT NULL,
    severity VARCHAR(16) NOT NULL,
    source_external_id VARCHAR(160) NOT NULL,
    target_external_id VARCHAR(160),
    finding_key VARCHAR(400) NOT NULL,
    title VARCHAR(240) NOT NULL,
    description TEXT NOT NULL,
    path_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_findings_snapshot_key UNIQUE (snapshot_id, finding_key)
);

CREATE INDEX idx_edges_snapshot_src ON graph_edges (snapshot_id, source_node_id);
CREATE INDEX idx_edges_snapshot_tgt ON graph_edges (snapshot_id, target_node_id);
CREATE INDEX idx_findings_snapshot ON findings (snapshot_id, severity);
CREATE INDEX idx_findings_snapshot_type ON findings (snapshot_id, finding_type);
CREATE INDEX idx_snapshots_workspace ON snapshots (workspace_id, created_at DESC);
CREATE INDEX idx_workspace_members_user ON workspace_members (user_id);
