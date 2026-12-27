package com.rbacauditor.drift;

import com.rbacauditor.drift.DriftDtos.ChangedNode;
import com.rbacauditor.drift.DriftDtos.DriftEdge;
import com.rbacauditor.drift.DriftDtos.DriftNode;
import com.rbacauditor.graph.GraphData;
import com.rbacauditor.graph.GraphEdgeData;
import com.rbacauditor.graph.GraphNodeData;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;

/**
 * Pure set-difference diff between two canonical graphs. Edges are keyed by the
 * (source external id, target external id, edge type) triple, never by database ids.
 */
public final class GraphDiffCalculator {

    private GraphDiffCalculator() {
    }

    public record GraphDiff(
            List<DriftNode> addedNodes,
            List<DriftNode> removedNodes,
            List<ChangedNode> changedNodes,
            List<DriftEdge> addedEdges,
            List<DriftEdge> removedEdges
    ) {
    }

    public static GraphDiff diff(GraphData base, GraphData compare) {
        Map<String, GraphNodeData> baseNodes = base.nodeIndex();
        Map<String, GraphNodeData> compareNodes = compare.nodeIndex();

        List<DriftNode> addedNodes = new ArrayList<>();
        for (GraphNodeData node : compareNodes.values()) {
            if (!baseNodes.containsKey(node.externalId())) {
                addedNodes.add(toDriftNode(node));
            }
        }
        List<DriftNode> removedNodes = new ArrayList<>();
        for (GraphNodeData node : baseNodes.values()) {
            if (!compareNodes.containsKey(node.externalId())) {
                removedNodes.add(toDriftNode(node));
            }
        }
        List<ChangedNode> changedNodes = new ArrayList<>();
        for (GraphNodeData before : baseNodes.values()) {
            GraphNodeData after = compareNodes.get(before.externalId());
            if (after != null && (before.nodeType() != after.nodeType()
                    || before.sensitivity() != after.sensitivity()
                    || !Objects.equals(before.label(), after.label()))) {
                changedNodes.add(new ChangedNode(
                        before.externalId(),
                        before.nodeType(), before.sensitivity(), before.label(),
                        after.nodeType(), after.sensitivity(), after.label()
                ));
            }
        }

        Map<String, GraphEdgeData> baseEdges = edgeIndex(base);
        Map<String, GraphEdgeData> compareEdges = edgeIndex(compare);

        List<DriftEdge> addedEdges = new ArrayList<>();
        for (Map.Entry<String, GraphEdgeData> entry : compareEdges.entrySet()) {
            if (!baseEdges.containsKey(entry.getKey())) {
                addedEdges.add(toDriftEdge(entry.getValue(), compareNodes));
            }
        }
        List<DriftEdge> removedEdges = new ArrayList<>();
        for (Map.Entry<String, GraphEdgeData> entry : baseEdges.entrySet()) {
            if (!compareEdges.containsKey(entry.getKey())) {
                removedEdges.add(toDriftEdge(entry.getValue(), baseNodes));
            }
        }

        return new GraphDiff(
                List.copyOf(addedNodes),
                List.copyOf(removedNodes),
                List.copyOf(changedNodes),
                List.copyOf(addedEdges),
                List.copyOf(removedEdges)
        );
    }

    public static String edgeKey(String source, String target, com.rbacauditor.graph.EdgeType edgeType) {
        return source + "\u0000" + target + "\u0000" + edgeType.name();
    }

    private static Map<String, GraphEdgeData> edgeIndex(GraphData graph) {
        Map<String, GraphEdgeData> index = new TreeMap<>();
        for (GraphEdgeData edge : graph.edges()) {
            index.put(GraphDiffCalculator.edgeKey(edge.source(), edge.target(), edge.edgeType()), edge);
        }
        return index;
    }

    private static DriftNode toDriftNode(GraphNodeData node) {
        return new DriftNode(node.externalId(), node.nodeType(), node.sensitivity(), node.label());
    }

    private static DriftEdge toDriftEdge(GraphEdgeData edge, Map<String, GraphNodeData> nodes) {
        GraphNodeData source = nodes.get(edge.source());
        GraphNodeData target = nodes.get(edge.target());
        return new DriftEdge(
                edge.source(),
                edge.target(),
                edge.edgeType(),
                source == null ? edge.source() : source.label(),
                target == null ? edge.target() : target.label()
        );
    }
}
