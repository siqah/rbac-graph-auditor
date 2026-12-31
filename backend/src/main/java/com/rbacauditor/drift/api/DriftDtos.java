package com.rbacauditor.drift.api;

import com.rbacauditor.graph.EdgeType;
import com.rbacauditor.graph.NodeType;
import com.rbacauditor.graph.Sensitivity;
import com.rbacauditor.snapshot.api.SnapshotDtos.FindingDto;
import com.rbacauditor.snapshot.api.SnapshotDtos.SnapshotDto;

import java.util.List;

public final class DriftDtos {

    private DriftDtos() {
    }

    public record DriftEdge(
            String source,
            String target,
            EdgeType edgeType,
            String sourceLabel,
            String targetLabel
    ) {
        public String key() {
            return source + "\u0000" + target + "\u0000" + edgeType.name();
        }
    }

    public record DriftNode(
            String externalId,
            NodeType nodeType,
            Sensitivity sensitivity,
            String label
    ) {
    }

    public record ChangedNode(
            String externalId,
            NodeType beforeNodeType,
            Sensitivity beforeSensitivity,
            String beforeLabel,
            NodeType afterNodeType,
            Sensitivity afterSensitivity,
            String afterLabel
    ) {
    }

    /**
     * A new or resolved finding plus the added/removed edges that lie on its proof path.
     * For {@code newFindings}, {@code triggeringEdges} are edges added in the compare snapshot.
     * For {@code resolvedFindings}, they are edges removed since the base snapshot.
     */
    public record DriftFinding(
            FindingDto finding,
            List<DriftEdge> triggeringEdges
    ) {
    }

    public record DriftSummary(
            int addedNodeCount,
            int removedNodeCount,
            int changedNodeCount,
            int addedEdgeCount,
            int removedEdgeCount,
            int newFindingCount,
            int resolvedFindingCount,
            int persistingFindingCount,
            int newEscalationPathCount,
            int newCriticalEscalationPathCount,
            int newHighEscalationPathCount,
            int newCycleCount,
            int newShadowAdminCount,
            int resolvedEscalationPathCount,
            int resolvedCycleCount,
            int resolvedShadowAdminCount,
            int newCriticalFindingCount,
            int resolvedCriticalFindingCount
    ) {
    }

    public record DriftReport(
            SnapshotDto base,
            SnapshotDto compare,
            DriftSummary summary,
            List<DriftNode> addedNodes,
            List<DriftNode> removedNodes,
            List<ChangedNode> changedNodes,
            List<DriftEdge> addedEdges,
            List<DriftEdge> removedEdges,
            List<DriftFinding> newFindings,
            List<DriftFinding> resolvedFindings
    ) {
    }
}
