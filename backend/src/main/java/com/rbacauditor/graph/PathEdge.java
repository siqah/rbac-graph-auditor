package com.rbacauditor.graph;

public record PathEdge(
        String source,
        String target,
        EdgeType edgeType
) {
    public String triple() {
        return source + "\u0000" + target + "\u0000" + edgeType.name();
    }
}
