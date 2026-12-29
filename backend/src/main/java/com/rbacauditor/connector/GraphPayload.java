package com.rbacauditor.connector;

import com.rbacauditor.graph.GraphEdgeData;
import com.rbacauditor.graph.GraphNodeData;

import java.util.List;

/**
 * Raw, normalized graph output from a {@link SnapshotConnector}. The connector service passes
 * the payload through {@code PolicyGraphAssembler}, which validates ids, enforces node and
 * edge limits, and produces the canonical {@code ParsedPolicy}.
 */
public record GraphPayload(
        List<GraphNodeData> nodes,
        List<GraphEdgeData> edges,
        List<String> warnings
) {

    public GraphPayload {
        nodes = nodes == null ? List.of() : List.copyOf(nodes);
        edges = edges == null ? List.of() : List.copyOf(edges);
        warnings = warnings == null ? List.of() : List.copyOf(warnings);
    }

    public GraphPayload(List<GraphNodeData> nodes, List<GraphEdgeData> edges) {
        this(nodes, edges, List.of());
    }
}
