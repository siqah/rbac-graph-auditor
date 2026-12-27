package com.rbacauditor.ingest;

import com.rbacauditor.graph.GraphData;

import java.util.List;

public record ParsedPolicy(GraphData graph, List<String> warnings) {
}
