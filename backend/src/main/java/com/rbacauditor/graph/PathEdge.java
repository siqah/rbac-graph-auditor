package com.rbacauditor.graph;

public record PathEdge(
        String source,
        String target,
        EdgeType edgeType
) {}
