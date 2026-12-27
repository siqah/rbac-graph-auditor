package com.rbacauditor.snapshot;

import com.rbacauditor.finding.Finding;
import com.rbacauditor.graph.AnalysisSummary;
import com.rbacauditor.graph.BlastRadiusEntry;
import com.rbacauditor.graph.EdgeType;
import com.rbacauditor.graph.FindingDraft;
import com.rbacauditor.graph.FindingPath;
import com.rbacauditor.graph.FindingType;
import com.rbacauditor.graph.NodeType;
import com.rbacauditor.graph.Sensitivity;
import com.rbacauditor.graph.Severity;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

public final class SnapshotDtos {

    private SnapshotDtos() {
    }

    public record SnapshotDto(
            UUID id,
            UUID workspaceId,
            String label,
            int totalNodes,
            int totalEdges,
            String source,
            Instant createdAt
    ) {
        public static SnapshotDto from(Snapshot snapshot) {
            return new SnapshotDto(
                    snapshot.getId(),
                    snapshot.getWorkspaceId(),
                    snapshot.getLabel(),
                    snapshot.getTotalNodes(),
                    snapshot.getTotalEdges(),
                    snapshot.getSource(),
                    snapshot.getCreatedAt()
            );
        }
    }

    public record GraphNodeDto(
            String externalId,
            NodeType nodeType,
            Sensitivity sensitivity,
            String label
    ) {
    }

    public record GraphEdgeDto(
            Long id,
            String source,
            String target,
            EdgeType edgeType
    ) {
    }

    public record GraphResponse(
            UUID snapshotId,
            List<GraphNodeDto> nodes,
            List<GraphEdgeDto> edges
    ) {
    }

    public record FindingDto(
            UUID id,
            String key,
            FindingType findingType,
            Severity severity,
            String sourceExternalId,
            String targetExternalId,
            FindingPath path,
            String title,
            String description,
            Instant createdAt
    ) {
        private static final Comparator<FindingDto> ORDER =
                Comparator.comparingInt((FindingDto f) -> severityRank(f.severity()))
                        .thenComparingInt(f -> typeRank(f.findingType()))
                        .thenComparingInt(f -> f.path().edges().size())
                        .thenComparing(FindingDto::sourceExternalId)
                        .thenComparing(f -> f.targetExternalId() == null ? "" : f.targetExternalId());

        public static FindingDto from(Finding finding) {
            return new FindingDto(
                    finding.getId(),
                    finding.getFindingKey(),
                    finding.getFindingType(),
                    finding.getSeverity(),
                    finding.getSourceExternalId(),
                    finding.getTargetExternalId(),
                    finding.getPath(),
                    finding.getTitle(),
                    finding.getDescription(),
                    finding.getCreatedAt()
            );
        }

        public static FindingDto fromDraft(FindingDraft draft, Instant createdAt) {
            return new FindingDto(
                    UUID.randomUUID(),
                    draft.key(),
                    draft.findingType(),
                    draft.severity(),
                    draft.sourceExternalId(),
                    draft.targetExternalId(),
                    draft.path(),
                    draft.title(),
                    draft.description(),
                    createdAt
            );
        }

        public static List<FindingDto> sorted(List<FindingDto> findings) {
            return findings.stream().sorted(ORDER).toList();
        }

        private static int severityRank(Severity severity) {
            return switch (severity) {
                case CRITICAL -> 0;
                case HIGH -> 1;
                case MEDIUM -> 2;
            };
        }

        private static int typeRank(FindingType type) {
            return switch (type) {
                case ESCALATION_PATH -> 0;
                case CYCLE -> 1;
                case SHADOW_ADMIN -> 2;
            };
        }
    }

    public record AnalysisResponse(
            SnapshotDto snapshot,
            AnalysisSummary summary,
            List<FindingDto> findings,
            List<BlastRadiusEntry> blastRadius
    ) {
    }

    public record IngestResponse(
            SnapshotDto snapshot,
            List<String> warnings,
            AnalysisSummary summary
    ) {
    }

    public record DemoLoadResponse(
            List<SnapshotDto> snapshots
    ) {
    }
}
