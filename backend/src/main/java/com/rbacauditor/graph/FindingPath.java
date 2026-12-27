package com.rbacauditor.graph;

import java.util.List;

/**
 * Proof attached to a finding.
 *
 * <ul>
 *   <li>{@code ESCALATION_PATH}: {@code nodes} is the ordered chain, {@code edges} has size {@code nodes - 1}.</li>
 *   <li>{@code CYCLE}: {@code nodes} lists each member once in cycle order and {@code edges} includes the
 *       closing edge back to {@code nodes[0]} (so {@code edges.size() == nodes.size()}).</li>
 *   <li>{@code SHADOW_ADMIN}: {@code nodes[0]} is the identity followed by reachable critical resources;
 *       {@code edges} is the union of shortest-path tree edges to those resources.</li>
 * </ul>
 */
public record FindingPath(
        List<PathNode> nodes,
        List<PathEdge> edges
) {
    public FindingPath {
        nodes = nodes == null ? List.of() : List.copyOf(nodes);
        edges = edges == null ? List.of() : List.copyOf(edges);
    }
}
