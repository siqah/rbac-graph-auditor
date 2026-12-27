package com.rbacauditor.graph;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Canonical, immutable view of one policy snapshot. Nodes and edges are always sorted so
 * that every algorithm and serialized finding is deterministic.
 */
public record GraphData(List<GraphNodeData> nodes, List<GraphEdgeData> edges) {

    public GraphData {
        List<GraphNodeData> sortedNodes = new ArrayList<>(nodes == null ? List.of() : nodes);
        sortedNodes.sort(GraphNodeData.BY_EXTERNAL_ID);
        List<GraphEdgeData> sortedEdges = new ArrayList<>(edges == null ? List.of() : edges);
        sortedEdges.sort(GraphEdgeData.BY_TRIPLE);
        nodes = List.copyOf(sortedNodes);
        edges = List.copyOf(sortedEdges);
    }

    public Map<String, GraphNodeData> nodeIndex() {
        Map<String, GraphNodeData> index = new TreeMap<>();
        for (GraphNodeData node : nodes) {
            index.put(node.externalId(), node);
        }
        return index;
    }
}
