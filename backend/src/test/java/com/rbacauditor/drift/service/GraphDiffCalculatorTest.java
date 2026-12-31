package com.rbacauditor.drift.service;

import com.rbacauditor.drift.service.GraphDiffCalculator.GraphDiff;
import com.rbacauditor.graph.EdgeType;
import com.rbacauditor.graph.GraphData;
import com.rbacauditor.graph.GraphEdgeData;
import com.rbacauditor.graph.GraphNodeData;
import com.rbacauditor.graph.NodeType;
import com.rbacauditor.graph.Sensitivity;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class GraphDiffCalculatorTest {

    @Test
    void computesNodeAndEdgeSetDifferencesByStableKeys() {
        GraphData base = new GraphData(
                java.util.List.of(
                        new GraphNodeData("user:a", NodeType.USER, Sensitivity.LOW, "A"),
                        new GraphNodeData("group:g", NodeType.GROUP, Sensitivity.LOW, "G"),
                        new GraphNodeData("role:r", NodeType.ROLE, Sensitivity.HIGH, "R"),
                        new GraphNodeData("resource:old", NodeType.RESOURCE, Sensitivity.MEDIUM, "Old")
                ),
                java.util.List.of(
                        new GraphEdgeData("user:a", "group:g", EdgeType.MEMBER_OF),
                        new GraphEdgeData("group:g", "role:r", EdgeType.MEMBER_OF),
                        new GraphEdgeData("role:r", "resource:old", EdgeType.CAN_READ)
                )
        );
        GraphData compare = new GraphData(
                java.util.List.of(
                        new GraphNodeData("user:a", NodeType.USER, Sensitivity.LOW, "Alice"),
                        new GraphNodeData("group:g", NodeType.GROUP, Sensitivity.LOW, "G"),
                        new GraphNodeData("role:r", NodeType.ROLE, Sensitivity.CRITICAL, "R"),
                        new GraphNodeData("resource:new", NodeType.RESOURCE, Sensitivity.CRITICAL, "New")
                ),
                java.util.List.of(
                        new GraphEdgeData("user:a", "group:g", EdgeType.MEMBER_OF),
                        new GraphEdgeData("group:g", "role:r", EdgeType.MEMBER_OF),
                        new GraphEdgeData("role:r", "resource:new", EdgeType.CAN_ADMIN)
                )
        );

        GraphDiff diff = GraphDiffCalculator.diff(base, compare);

        assertThat(diff.addedNodes()).extracting("externalId").containsExactly("resource:new");
        assertThat(diff.removedNodes()).extracting("externalId").containsExactly("resource:old");
        assertThat(diff.changedNodes()).hasSize(2);
        assertThat(diff.changedNodes()).anySatisfy(node -> {
            assertThat(node.externalId()).isEqualTo("user:a");
            assertThat(node.beforeLabel()).isEqualTo("A");
            assertThat(node.afterLabel()).isEqualTo("Alice");
        });
        assertThat(diff.changedNodes()).anySatisfy(node -> {
            assertThat(node.externalId()).isEqualTo("role:r");
            assertThat(node.beforeSensitivity()).isEqualTo(Sensitivity.HIGH);
            assertThat(node.afterSensitivity()).isEqualTo(Sensitivity.CRITICAL);
        });

        assertThat(diff.addedEdges()).hasSize(1);
        assertThat(diff.addedEdges().get(0).source()).isEqualTo("role:r");
        assertThat(diff.addedEdges().get(0).sourceLabel()).isEqualTo("R");
        assertThat(diff.addedEdges().get(0).targetLabel()).isEqualTo("New");
        assertThat(diff.removedEdges()).hasSize(1);
        assertThat(diff.removedEdges().get(0).target()).isEqualTo("resource:old");
        assertThat(diff.removedEdges().get(0).targetLabel()).isEqualTo("Old");
    }

    @Test
    void identicalGraphsProduceEmptyDiff() {
        GraphData graph = new GraphData(
                java.util.List.of(
                        new GraphNodeData("user:a", NodeType.USER, Sensitivity.LOW, "A"),
                        new GraphNodeData("role:r", NodeType.ROLE, Sensitivity.HIGH, "R")
                ),
                java.util.List.of(new GraphEdgeData("user:a", "role:r", EdgeType.ASSUMES))
        );
        GraphDiff diff = GraphDiffCalculator.diff(graph, graph);
        assertThat(diff.addedNodes()).isEmpty();
        assertThat(diff.removedNodes()).isEmpty();
        assertThat(diff.changedNodes()).isEmpty();
        assertThat(diff.addedEdges()).isEmpty();
        assertThat(diff.removedEdges()).isEmpty();
    }
}
