package com.rbacauditor.graph;

import com.rbacauditor.finding.domain.FindingKeys;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;

import static org.assertj.core.api.Assertions.assertThat;

class GraphAnalyzerTest {

    private final GraphAnalyzer analyzer = new GraphAnalyzer();

    @Test
    void findsShortestEscalationPathWithBreadthFirstSearch() {
        List<GraphNodeData> nodes = List.of(
                node("user:intern", NodeType.USER, Sensitivity.LOW),
                node("group:qa", NodeType.GROUP, Sensitivity.LOW),
                node("role:staging", NodeType.ROLE, Sensitivity.MEDIUM),
                node("role:admin", NodeType.ROLE, Sensitivity.CRITICAL),
                node("role:super", NodeType.ROLE, Sensitivity.HIGH),
                node("policy:AssumeRole", NodeType.POLICY, Sensitivity.CRITICAL),
                node("resource:prod_db", NodeType.RESOURCE, Sensitivity.CRITICAL)
        );
        List<GraphEdgeData> edges = List.of(
                edge("user:intern", "group:qa", EdgeType.MEMBER_OF),
                edge("group:qa", "role:staging", EdgeType.MEMBER_OF),
                // Longer route to role:admin through a policy; BFS must prefer the direct shortcut.
                edge("role:staging", "policy:AssumeRole", EdgeType.GRANTS),
                edge("policy:AssumeRole", "role:admin", EdgeType.ASSUMES),
                edge("role:staging", "role:admin", EdgeType.ASSUMES),
                edge("role:admin", "role:super", EdgeType.ASSUMES),
                edge("policy:AssumeRole", "resource:prod_db", EdgeType.CAN_ADMIN)
        );

        AnalysisResult result = analyzer.analyze(new GraphData(nodes, edges));
        List<FindingDraft> escalations = result.findings().stream()
                .filter(f -> f.findingType() == FindingType.ESCALATION_PATH)
                .toList();

        FindingDraft toAdmin = escalations.stream()
                .filter(f -> "role:admin".equals(f.targetExternalId()))
                .findFirst().orElseThrow();

        assertThat(toAdmin.severity()).isEqualTo(Severity.CRITICAL);
        assertThat(toAdmin.sourceExternalId()).isEqualTo("user:intern");
        assertThat(toAdmin.key()).isEqualTo(FindingKeys.escalation("user:intern", "role:admin"));
        assertThat(toAdmin.path().nodes()).extracting(PathNode::externalId)
                .containsExactly("user:intern", "group:qa", "role:staging", "role:admin");
        assertThat(toAdmin.path().edges()).extracting(PathEdge::edgeType)
                .containsExactly(EdgeType.MEMBER_OF, EdgeType.MEMBER_OF, EdgeType.ASSUMES);
        assertThat(toAdmin.description()).contains("in 3 hops");

        // The direct edge takes precedence over the four-edge policy detour.
        assertThat(toAdmin.path().edges()).hasSize(3);

        FindingDraft toSuper = escalations.stream()
                .filter(f -> "role:super".equals(f.targetExternalId()))
                .findFirst().orElseThrow();
        assertThat(toSuper.severity()).isEqualTo(Severity.HIGH);
        assertThat(toSuper.path().edges()).hasSize(4);

        FindingDraft toProdDb = escalations.stream()
                .filter(f -> "resource:prod_db".equals(f.targetExternalId()))
                .findFirst().orElseThrow();
        assertThat(toProdDb.path().nodes()).extracting(PathNode::externalId)
                .containsExactly("user:intern", "group:qa", "role:staging", "policy:AssumeRole", "resource:prod_db");

        // Policies can be marked CRITICAL in metadata, but they are capability definitions, not escalation endpoints.
        assertThat(escalations).noneMatch(f -> "policy:AssumeRole".equals(f.targetExternalId()));
        // Only USER nodes are escalation sources.
        assertThat(escalations).allMatch(f -> f.sourceExternalId().startsWith("user:"));
        assertThat(result.summary().criticalEscalationPaths()).isEqualTo(2);
        assertThat(result.summary().highEscalationPaths()).isEqualTo(1);
        assertThat(result.summary().userCount()).isEqualTo(1);
    }

    @Test
    void detectsStronglyConnectedComponentsAndSelfLoopsWithTarjan() {
        List<GraphNodeData> nodes = List.of(
                node("role:a", NodeType.ROLE, Sensitivity.HIGH),
                node("role:b", NodeType.ROLE, Sensitivity.MEDIUM),
                node("role:c", NodeType.ROLE, Sensitivity.LOW),
                node("role:d", NodeType.ROLE, Sensitivity.LOW),
                node("role:e", NodeType.ROLE, Sensitivity.LOW),
                node("role:f", NodeType.ROLE, Sensitivity.LOW)
        );
        List<GraphEdgeData> edges = List.of(
                edge("role:a", "role:b", EdgeType.ASSUMES),
                edge("role:b", "role:c", EdgeType.ASSUMES),
                edge("role:c", "role:a", EdgeType.ASSUMES),
                edge("role:c", "role:e", EdgeType.ASSUMES),
                edge("role:d", "role:d", EdgeType.ASSUMES),
                edge("role:e", "role:f", EdgeType.ASSUMES)
        );

        AnalysisResult result = analyzer.analyze(new GraphData(nodes, edges));
        List<FindingDraft> cycles = result.findings().stream()
                .filter(f -> f.findingType() == FindingType.CYCLE)
                .toList();

        assertThat(cycles).hasSize(2);
        FindingDraft threeNodeCycle = cycles.stream()
                .filter(f -> f.path().nodes().size() == 3)
                .findFirst().orElseThrow();
        assertThat(threeNodeCycle.path().nodes()).extracting(PathNode::externalId)
                .containsExactly("role:a", "role:b", "role:c");
        assertThat(threeNodeCycle.path().edges()).hasSize(3);
        assertThat(threeNodeCycle.path().edges().get(2).target()).isEqualTo("role:a");
        assertThat(threeNodeCycle.severity()).isEqualTo(Severity.HIGH);
        assertThat(threeNodeCycle.key()).isEqualTo(FindingKeys.cycle(List.of("role:c", "role:a", "role:b")));
        assertThat(threeNodeCycle.sourceExternalId()).isEqualTo("role:a");
        assertThat(threeNodeCycle.targetExternalId()).isNull();

        FindingDraft selfLoop = cycles.stream()
                .filter(f -> f.path().nodes().size() == 1)
                .findFirst().orElseThrow();
        assertThat(selfLoop.path().nodes()).extracting(PathNode::externalId).containsExactly("role:d");
        assertThat(selfLoop.path().edges()).extracting(PathEdge::source).containsExactly("role:d");
        assertThat(selfLoop.severity()).isEqualTo(Severity.MEDIUM);
        assertThat(selfLoop.title()).contains("Self-referencing");
        // The acyclic chain e -> f must never be reported.
        assertThat(cycles).noneMatch(f -> f.path().nodes().stream().anyMatch(n -> n.externalId().equals("role:f")));
        assertThat(result.summary().cycles()).isEqualTo(2);
    }

    @Test
    void computesDfsBlastRadiusRankingAndShadowAdmins() {
        List<GraphNodeData> nodes = new ArrayList<>(List.of(
                node("user:wide", NodeType.USER, Sensitivity.LOW),
                node("user:mid", NodeType.USER, Sensitivity.LOW),
                node("user:narrow", NodeType.USER, Sensitivity.LOW),
                node("user:none", NodeType.USER, Sensitivity.LOW),
                node("role:wide_bundle", NodeType.ROLE, Sensitivity.HIGH),
                node("role:mid_bundle", NodeType.ROLE, Sensitivity.MEDIUM),
                node("policy:p_wide", NodeType.POLICY, Sensitivity.LOW),
                node("policy:p_mid", NodeType.POLICY, Sensitivity.LOW),
                node("resource:r1", NodeType.RESOURCE, Sensitivity.CRITICAL),
                node("resource:r2", NodeType.RESOURCE, Sensitivity.CRITICAL),
                node("resource:r3", NodeType.RESOURCE, Sensitivity.CRITICAL),
                node("resource:r4", NodeType.RESOURCE, Sensitivity.CRITICAL),
                node("resource:r5", NodeType.RESOURCE, Sensitivity.CRITICAL),
                node("resource:high", NodeType.RESOURCE, Sensitivity.HIGH),
                node("resource:low", NodeType.RESOURCE, Sensitivity.LOW)
        ));
        List<GraphEdgeData> edges = List.of(
                edge("user:wide", "role:wide_bundle", EdgeType.ASSUMES),
                edge("role:wide_bundle", "policy:p_wide", EdgeType.GRANTS),
                edge("policy:p_wide", "resource:r1", EdgeType.CAN_ADMIN),
                edge("policy:p_wide", "resource:r2", EdgeType.CAN_ADMIN),
                edge("policy:p_wide", "resource:r3", EdgeType.CAN_ADMIN),
                edge("policy:p_wide", "resource:r4", EdgeType.CAN_ADMIN),
                edge("policy:p_wide", "resource:high", EdgeType.CAN_READ),
                edge("policy:p_wide", "resource:low", EdgeType.CAN_READ),
                edge("user:mid", "role:mid_bundle", EdgeType.ASSUMES),
                edge("role:mid_bundle", "policy:p_mid", EdgeType.GRANTS),
                edge("policy:p_mid", "resource:r1", EdgeType.CAN_READ),
                edge("policy:p_mid", "resource:r2", EdgeType.CAN_READ),
                edge("policy:p_mid", "resource:r3", EdgeType.CAN_READ),
                edge("user:narrow", "resource:r5", EdgeType.CAN_READ)
        );

        AnalysisResult result = analyzer.analyze(new GraphData(nodes, edges));

        assertThat(result.blastRadius()).extracting(BlastRadiusEntry::externalId)
                .containsExactly("user:wide", "user:mid", "user:narrow", "user:none");
        assertThat(result.blastRadius()).extracting(BlastRadiusEntry::rank).containsExactly(1, 2, 3, 4);

        BlastRadiusEntry wide = result.blastRadius().get(0);
        assertThat(wide.reachableResources()).isEqualTo(6);
        assertThat(wide.criticalResources()).isEqualTo(4);
        assertThat(wide.highResources()).isEqualTo(1);
        assertThat(wide.lowResources()).isEqualTo(1);
        assertThat(wide.reachableRoles()).isEqualTo(1);
        assertThat(wide.reachableNodes()).isEqualTo(8);

        List<FindingDraft> shadowAdmins = result.findings().stream()
                .filter(f -> f.findingType() == FindingType.SHADOW_ADMIN)
                .toList();
        // 5 critical resources -> threshold max(2, ceil(5 * 0.6)) = 3.
        assertThat(shadowAdmins).extracting(FindingDraft::sourceExternalId)
                .containsExactlyInAnyOrder("user:wide", "user:mid");

        FindingDraft wideFinding = shadowAdmins.stream()
                .filter(f -> f.sourceExternalId().equals("user:wide")).findFirst().orElseThrow();
        assertThat(wideFinding.severity()).isEqualTo(Severity.CRITICAL);
        assertThat(wideFinding.key()).isEqualTo(FindingKeys.shadowAdmin("user:wide"));
        assertThat(wideFinding.path().nodes()).extracting(PathNode::externalId)
                .containsExactly("user:wide", "resource:r1", "resource:r2", "resource:r3", "resource:r4");
        // Tree edges: user -> role, role -> policy, and the four grants to critical resources.
        assertThat(wideFinding.path().edges()).hasSize(6);

        FindingDraft midFinding = shadowAdmins.stream()
                .filter(f -> f.sourceExternalId().equals("user:mid")).findFirst().orElseThrow();
        assertThat(midFinding.severity()).isEqualTo(Severity.HIGH);
        assertThat(midFinding.path().edges()).hasSize(5);

        assertThat(result.summary().shadowAdmins()).isEqualTo(2);
        assertThat(result.summary().criticalResourceCount()).isEqualTo(5);
    }

    @Test
    void doesNotCreateShadowAdminFindingsWhenThereAreTooFewCriticalResources() {
        List<GraphNodeData> nodes = List.of(
                node("user:solo", NodeType.USER, Sensitivity.LOW),
                node("resource:only_critical", NodeType.RESOURCE, Sensitivity.CRITICAL)
        );
        List<GraphEdgeData> edges = List.of(edge("user:solo", "resource:only_critical", EdgeType.CAN_ADMIN));

        AnalysisResult result = analyzer.analyze(new GraphData(nodes, edges));

        assertThat(result.findings()).extracting(FindingDraft::findingType)
                .containsExactly(FindingType.ESCALATION_PATH);
        assertThat(result.summary().shadowAdmins()).isZero();
        assertThat(result.blastRadius()).hasSize(1);
        assertThat(result.blastRadius().get(0).reachableResources()).isEqualTo(1);
    }

    @Test
    void analysisIsDeterministicEvenWhenInputOrderIsShuffled() {
        List<GraphNodeData> nodes = new ArrayList<>(List.of(
                node("user:zoe", NodeType.USER, Sensitivity.LOW),
                node("user:amy", NodeType.USER, Sensitivity.LOW),
                node("group:g", NodeType.GROUP, Sensitivity.LOW),
                node("role:r1", NodeType.ROLE, Sensitivity.HIGH),
                node("role:r2", NodeType.ROLE, Sensitivity.CRITICAL),
                node("resource:res", NodeType.RESOURCE, Sensitivity.CRITICAL)
        ));
        List<GraphEdgeData> edges = new ArrayList<>(List.of(
                edge("user:zoe", "group:g", EdgeType.MEMBER_OF),
                edge("user:amy", "group:g", EdgeType.MEMBER_OF),
                edge("group:g", "role:r1", EdgeType.MEMBER_OF),
                edge("role:r1", "role:r2", EdgeType.ASSUMES),
                edge("role:r2", "resource:res", EdgeType.CAN_ADMIN),
                edge("role:r2", "role:r1", EdgeType.ASSUMES)
        ));

        AnalysisResult first = analyzer.analyze(new GraphData(nodes, edges));
        Collections.shuffle(nodes, new Random(42));
        Collections.shuffle(edges, new Random(7));
        AnalysisResult second = analyzer.analyze(new GraphData(nodes, edges));

        assertThat(second.findings()).containsExactlyInAnyOrderElementsOf(first.findings());
        assertThat(second.blastRadius()).isEqualTo(first.blastRadius());
        assertThat(second.summary()).isEqualTo(first.summary());
    }

    private static GraphNodeData node(String id, NodeType type, Sensitivity sensitivity) {
        return new GraphNodeData(id, type, sensitivity, id);
    }

    private static GraphEdgeData edge(String source, String target, EdgeType type) {
        return new GraphEdgeData(source, target, type);
    }
}
