package com.rbacauditor.connector.provider;

import com.rbacauditor.connector.domain.GraphPayload;
import com.rbacauditor.graph.EdgeType;
import com.rbacauditor.graph.GraphEdgeData;
import com.rbacauditor.graph.GraphNodeData;
import com.rbacauditor.graph.NodeType;
import com.rbacauditor.graph.Sensitivity;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

/**
 * Accumulates connector nodes and edges with deterministic ordering, deduplication, and
 * sensitivity upgrades when several providers grant access to the same entity.
 */
final class ConnectorGraphBuilder {

    private final Map<String, GraphNodeData> nodes = new TreeMap<>();
    private final Set<GraphEdgeData> edges = new LinkedHashSet<>();

    void addNode(String externalId, NodeType type, Sensitivity sensitivity, String label) {
        String id = ConnectorIds.externalId(externalId);
        String cleanLabel = ConnectorIds.label(label, id);
        GraphNodeData existing = nodes.get(id);
        if (existing == null) {
            nodes.put(id, new GraphNodeData(id, type, sensitivity, cleanLabel));
            return;
        }
        Sensitivity merged = sensitivityRank(sensitivity) > sensitivityRank(existing.sensitivity())
                ? sensitivity
                : existing.sensitivity();
        if (merged != existing.sensitivity()) {
            nodes.put(id, new GraphNodeData(id, existing.nodeType(), merged, existing.label()));
        }
    }

    void addEdge(String source, String target, EdgeType edgeType) {
        edges.add(new GraphEdgeData(ConnectorIds.externalId(source), ConnectorIds.externalId(target), edgeType));
    }

    boolean hasNode(String externalId) {
        return nodes.containsKey(ConnectorIds.externalId(externalId));
    }

    GraphPayload build(java.util.List<String> warnings) {
        return new GraphPayload(
                new ArrayList<>(nodes.values()),
                new ArrayList<>(edges),
                warnings == null ? java.util.List.of() : warnings);
    }

    private static int sensitivityRank(Sensitivity sensitivity) {
        return switch (sensitivity) {
            case LOW -> 0;
            case MEDIUM -> 1;
            case HIGH -> 2;
            case CRITICAL -> 3;
        };
    }
}
