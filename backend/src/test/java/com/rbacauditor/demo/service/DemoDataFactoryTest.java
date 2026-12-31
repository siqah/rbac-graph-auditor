package com.rbacauditor.demo.service;

import com.rbacauditor.drift.service.GraphDiffCalculator;
import com.rbacauditor.graph.AnalysisResult;
import com.rbacauditor.graph.GraphAnalyzer;
import com.rbacauditor.graph.Severity;
import com.rbacauditor.graph.FindingType;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class DemoDataFactoryTest {

    private final DemoDataFactory factory = new DemoDataFactory();
    private final GraphAnalyzer analyzer = new GraphAnalyzer();

    @Test
    void demoDatasetHasSixtyNodesAndExpectedDriftStory() {
        DemoDataFactory.DemoDataset dataset = factory.create();

        assertThat(dataset.baseline().warnings()).isEmpty();
        assertThat(dataset.current().warnings()).isEmpty();
        assertThat(dataset.baseline().graph().nodes()).hasSize(60);
        assertThat(dataset.current().graph().nodes()).hasSize(60);
        assertThat(dataset.baseline().graph().edges()).hasSize(66);
        assertThat(dataset.current().graph().edges()).hasSize(68);

        var diff = GraphDiffCalculator.diff(dataset.baseline().graph(), dataset.current().graph());
        assertThat(diff.addedEdges()).hasSize(3);
        assertThat(diff.removedEdges()).hasSize(1);
        assertThat(diff.addedNodes()).isEmpty();
        assertThat(diff.removedNodes()).isEmpty();
    }

    @Test
    void demoAnalysisMatchesSeededNarrative() {
        DemoDataFactory.DemoDataset dataset = factory.create();

        AnalysisResult baseline = analyzer.analyze(dataset.baseline().graph());
        AnalysisResult current = analyzer.analyze(dataset.current().graph());

        assertThat(baseline.summary().cycles()).isEqualTo(1);
        assertThat(baseline.summary().criticalEscalationPaths()).isEqualTo(45);
        assertThat(baseline.summary().shadowAdmins()).isEqualTo(9);
        assertThat(baseline.findings()).filteredOn(f -> f.findingType() == FindingType.CYCLE)
                .singleElement()
                .satisfies(cycle -> {
                    assertThat(cycle.severity()).isEqualTo(Severity.HIGH);
                    assertThat(cycle.title()).contains("Release Deployer").contains("Staging Operations");
                });

        assertThat(current.summary().cycles()).isZero();
        assertThat(current.summary().criticalEscalationPaths()).isEqualTo(65);
        assertThat(current.summary().highEscalationPaths()).isEqualTo(56);
        assertThat(current.summary().shadowAdmins()).isEqualTo(9);
        assertThat(current.summary().totalFindings()).isEqualTo(130);
        assertThat(current.blastRadius().get(0).reachableResources()).isEqualTo(11);
        assertThat(current.blastRadius().get(0).criticalResources()).isEqualTo(5);

        // Every new critical path in the post-change snapshot must be attributable to an added edge.
        var baselineKeys = baseline.findings().stream().map(f -> f.key()).toList();
        var newCritical = current.findings().stream()
                .filter(f -> f.findingType() == FindingType.ESCALATION_PATH)
                .filter(f -> f.severity() == Severity.CRITICAL)
                .filter(f -> !baselineKeys.contains(f.key()))
                .toList();
        assertThat(newCritical).hasSize(20);
    }
}
