package com.rbacauditor.graph;

/**
 * Aggregate metrics for one analyzed graph. Shared by the overview dashboard, simulation
 * responses, and drift reports so every view reports consistent finding counts.
 */
public record AnalysisSummary(
        int totalNodes,
        int totalEdges,
        int userCount,
        int criticalResourceCount,
        int totalFindings,
        int criticalFindings,
        int highFindings,
        int mediumFindings,
        int escalationPaths,
        int criticalEscalationPaths,
        int highEscalationPaths,
        int cycles,
        int shadowAdmins
) {
    public static AnalysisSummary of(GraphData graph, java.util.List<FindingDraft> findings) {
        int users = 0;
        int criticalResources = 0;
        for (GraphNodeData node : graph.nodes()) {
            if (node.nodeType() == NodeType.USER) {
                users++;
            }
            if (node.nodeType() == NodeType.RESOURCE && node.sensitivity() == Sensitivity.CRITICAL) {
                criticalResources++;
            }
        }

        int critical = 0;
        int high = 0;
        int medium = 0;
        int escalation = 0;
        int criticalEscalation = 0;
        int highEscalation = 0;
        int cycles = 0;
        int shadowAdmins = 0;

        for (FindingDraft finding : findings) {
            switch (finding.severity()) {
                case CRITICAL -> critical++;
                case HIGH -> high++;
                case MEDIUM -> medium++;
            }
            switch (finding.findingType()) {
                case ESCALATION_PATH -> {
                    escalation++;
                    if (finding.severity() == Severity.CRITICAL) {
                        criticalEscalation++;
                    } else if (finding.severity() == Severity.HIGH) {
                        highEscalation++;
                    }
                }
                case CYCLE -> cycles++;
                case SHADOW_ADMIN -> shadowAdmins++;
            }
        }

        return new AnalysisSummary(
                graph.nodes().size(),
                graph.edges().size(),
                users,
                criticalResources,
                findings.size(),
                critical,
                high,
                medium,
                escalation,
                criticalEscalation,
                highEscalation,
                cycles,
                shadowAdmins
        );
    }
}
