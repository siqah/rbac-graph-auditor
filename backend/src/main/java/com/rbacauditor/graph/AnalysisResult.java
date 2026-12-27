package com.rbacauditor.graph;

import java.util.List;

public record AnalysisResult(
        List<FindingDraft> findings,
        List<BlastRadiusEntry> blastRadius,
        AnalysisSummary summary
) {
}
