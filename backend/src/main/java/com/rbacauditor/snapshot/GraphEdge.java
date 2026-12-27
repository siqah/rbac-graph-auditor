package com.rbacauditor.snapshot;

import com.rbacauditor.graph.EdgeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.util.UUID;

@Entity
@Table(name = "graph_edges")
public class GraphEdge {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "snapshot_id", nullable = false)
    private UUID snapshotId;

    @Column(name = "source_node_id", nullable = false)
    private UUID sourceNodeId;

    @Column(name = "target_node_id", nullable = false)
    private UUID targetNodeId;

    @Enumerated(EnumType.STRING)
    @Column(name = "edge_type", nullable = false, length = 40)
    private EdgeType edgeType;

    protected GraphEdge() {
    }

    public GraphEdge(UUID snapshotId, UUID sourceNodeId, UUID targetNodeId, EdgeType edgeType) {
        this.snapshotId = snapshotId;
        this.sourceNodeId = sourceNodeId;
        this.targetNodeId = targetNodeId;
        this.edgeType = edgeType;
    }

    public Long getId() {
        return id;
    }

    public UUID getSnapshotId() {
        return snapshotId;
    }

    public UUID getSourceNodeId() {
        return sourceNodeId;
    }

    public UUID getTargetNodeId() {
        return targetNodeId;
    }

    public EdgeType getEdgeType() {
        return edgeType;
    }
}
