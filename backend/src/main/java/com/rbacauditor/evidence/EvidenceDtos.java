package com.rbacauditor.evidence;

import com.rbacauditor.graph.AnalysisSummary;
import com.rbacauditor.graph.BlastRadiusEntry;
import com.rbacauditor.snapshot.SnapshotDtos.FindingDto;
import com.rbacauditor.snapshot.SnapshotDtos.SnapshotDto;
import com.rbacauditor.workspace.MemberRole;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class EvidenceDtos {

    private EvidenceDtos() {
    }

    public record EvidenceWorkspace(
            UUID id,
            String name
    ) {
    }

    public record EvidenceActor(
            UUID userId,
            String email,
            String displayName,
            MemberRole role
    ) {
    }

    public record EvidenceReport(
            Instant generatedAt,
            EvidenceWorkspace workspace,
            EvidenceActor generatedBy,
            SnapshotDto snapshot,
            AnalysisSummary summary,
            List<FindingDto> findings,
            List<BlastRadiusEntry> blastRadius
    ) {
    }

    public record EvidenceCsv(
            String fileName,
            String content,
            int rowCount
    ) {
    }
}
