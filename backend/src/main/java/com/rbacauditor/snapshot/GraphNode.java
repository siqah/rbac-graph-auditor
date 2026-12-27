package com.rbacauditor.snapshot;

import com.rbacauditor.graph.GraphNodeData;
import com.rbacauditor.graph.NodeType;
import com.rbacauditor.graph.Sensitivity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import java.util.UUID;

@Entity
@Table(name = "graph_nodes",
        uniqueConstraints = @UniqueConstraint(name = "uq_graph_nodes_snapshot_external",
                columnNames = {"snapshot_id", "external_id"}))
public class GraphNode {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "snapshot_id", nullable = false)
    private UUID snapshotId;

    @Column(name = "external_id", nullable = false, length = 160)
    private String externalId;

    @Enumerated(EnumType.STRING)
    @Column(name = "node_type", nullable = false, length = 30)
    private NodeType nodeType;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Sensitivity sensitivity;

    @Column(nullable = false, length = 200)
    private String label;

    protected GraphNode() {
    }

    public GraphNode(UUID snapshotId, GraphNodeData data) {
        this.snapshotId = snapshotId;
        this.externalId = data.externalId();
        this.nodeType = data.nodeType();
        this.sensitivity = data.sensitivity();
        this.label = data.label();
    }

    public GraphNodeData toData() {
        return new GraphNodeData(externalId, nodeType, sensitivity, label);
    }

    public UUID getId() {
        return id;
    }

    public UUID getSnapshotId() {
        return snapshotId;
    }

    public String getExternalId() {
        return externalId;
    }

    public NodeType getNodeType() {
        return nodeType;
    }

    public Sensitivity getSensitivity() {
        return sensitivity;
    }

    public String getLabel() {
        return label;
    }
}
