package com.rbacauditor.connector.domain;

import com.rbacauditor.workspace.domain.Workspace;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import java.time.Instant;
import java.util.UUID;

/**
 * Workspace-scoped connector registration. The provider configuration (including secrets)
 * is stored only as AES-256-GCM ciphertext in {@code config_ciphertext}.
 */
@Entity
@Table(name = "connector_configs",
        uniqueConstraints = @UniqueConstraint(name = "uq_connector_configs_workspace_name",
                columnNames = {"workspace_id", "name"}))
public class Connector {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "workspace_id", nullable = false)
    private UUID workspaceId;

    @Column(nullable = false, length = 60)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(name = "connector_type", nullable = false, length = 30)
    private ConnectorType type;

    @Column(name = "config_ciphertext", nullable = false, columnDefinition = "TEXT")
    private String configCiphertext;

    @Column(name = "last_snapshot_id")
    private UUID lastSnapshotId;

    @Column(name = "last_synced_at")
    private Instant lastSyncedAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Connector() {
    }

    public Connector(UUID workspaceId, String name, ConnectorType type, String configCiphertext, Instant createdAt) {
        this.workspaceId = workspaceId;
        this.name = name;
        this.type = type;
        this.configCiphertext = configCiphertext;
        this.createdAt = createdAt;
    }

    public void markSynced(UUID snapshotId, Instant syncedAt) {
        this.lastSnapshotId = snapshotId;
        this.lastSyncedAt = syncedAt;
    }

    public UUID getId() {
        return id;
    }

    public UUID getWorkspaceId() {
        return workspaceId;
    }

    public String getName() {
        return name;
    }

    public ConnectorType getType() {
        return type;
    }

    public String getConfigCiphertext() {
        return configCiphertext;
    }

    public UUID getLastSnapshotId() {
        return lastSnapshotId;
    }

    public Instant getLastSyncedAt() {
        return lastSyncedAt;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
