package com.rbacauditor.simulate.api;

import com.rbacauditor.graph.AnalysisSummary;
import com.rbacauditor.graph.EdgeType;
import com.rbacauditor.snapshot.api.SnapshotDtos.FindingDto;

import java.util.List;
import java.util.UUID;

public final class SimulationDtos {

    private SimulationDtos() {
    }

    public record NewEdgeInput(
            String source,
            String target,
            EdgeType edgeType
    ) {
    }

    public record SimulationRequest(
            List<Long> removedEdgeIds,
            List<NewEdgeInput> addedEdges
    ) {
    }

    public record SimulatedEdge(
            String source,
            String target,
            EdgeType edgeType
    ) {
    }

    public record BlastRadiusChange(
            String externalId,
            String label,
            int beforeResources,
            int afterResources,
            int deltaResources,
            int beforeCriticalResources,
            int afterCriticalResources,
            int deltaCriticalResources
    ) {
    }

    public record SimulationResponse(
            UUID snapshotId,
            List<Long> removedEdgeIds,
            List<SimulatedEdge> addedEdges,
            AnalysisSummary baseline,
            AnalysisSummary simulated,
            int persistingFindingCount,
            List<FindingDto> resolvedFindings,
            List<FindingDto> introducedFindings,
            List<FindingDto> simulatedFindings,
            List<BlastRadiusChange> blastRadiusChanges
    ) {
    }
}
