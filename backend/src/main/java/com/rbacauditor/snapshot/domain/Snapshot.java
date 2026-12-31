package com.rbacauditor.snapshot.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "snapshots")
public class Snapshot {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "workspace_id", nullable = false)
    private UUID workspaceId;

    @Column(nullable = false, length = 80)
    private String label;

    @Column(name = "total_nodes", nullable = false)
    private int totalNodes;

    @Column(name = "total_edges", nullable = false)
    private int totalEdges;

    @Column(nullable = false, length = 40)
    private String source;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Snapshot() {
    }

    public Snapshot(UUID workspaceId, String label, int totalNodes, int totalEdges, String source, Instant createdAt) {
        this.workspaceId = workspaceId;
        this.label = label;
        this.totalNodes = totalNodes;
        this.totalEdges = totalEdges;
        this.source = source;
        this.createdAt = createdAt;
    }

    public UUID getId() {
        return id;
    }

    public UUID getWorkspaceId() {
        return workspaceId;
    }

    public String getLabel() {
        return label;
    }

    public int getTotalNodes() {
        return totalNodes;
    }

    public int getTotalEdges() {
        return totalEdges;
    }

    public String getSource() {
        return source;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
