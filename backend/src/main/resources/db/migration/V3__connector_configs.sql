-- External snapshot connectors. Provider credentials and settings are stored as one
-- AES-256-GCM ciphertext blob (keyed by APP_ENCRYPTION_KEY); plaintext secrets never hit the database.
CREATE TABLE connector_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name VARCHAR(60) NOT NULL,
    connector_type VARCHAR(30) NOT NULL,
    config_ciphertext TEXT NOT NULL,
    last_snapshot_id UUID REFERENCES snapshots(id) ON DELETE SET NULL,
    last_synced_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_connector_configs_workspace_name UNIQUE (workspace_id, name)
);

CREATE INDEX idx_connector_configs_workspace ON connector_configs (workspace_id, created_at DESC);
