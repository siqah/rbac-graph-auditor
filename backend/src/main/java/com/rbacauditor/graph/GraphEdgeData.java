package com.rbacauditor.graph;

import java.util.Comparator;

/**
 * A directed privilege-flow edge: privilege moves from {@code source} to {@code target}.
 */
public record GraphEdgeData(
        String source,
        String target,
        EdgeType edgeType
) {
    public static final Comparator<GraphEdgeData> BY_TRIPLE =
            Comparator.comparing(GraphEdgeData::source)
                    .thenComparing(GraphEdgeData::target)
                    .thenComparing(e -> e.edgeType().name());

    public PathEdge toPathEdge() {
        return new PathEdge(source, target, edgeType);
    }

    public String triple() {
        return source + "\u0000" + target + "\u0000" + edgeType.name();
    }
}
