package com.rbacauditor.simulate.service;

import com.rbacauditor.common.ApiException;
import com.rbacauditor.finding.repository.FindingRepository;
import com.rbacauditor.graph.AnalysisResult;
import com.rbacauditor.graph.AnalysisSummary;
import com.rbacauditor.graph.BlastRadiusEntry;
import com.rbacauditor.graph.GraphAnalyzer;
import com.rbacauditor.graph.GraphData;
import com.rbacauditor.graph.GraphEdgeData;
import com.rbacauditor.graph.GraphNodeData;
import com.rbacauditor.ingest.PolicyGraphAssembler;
import com.rbacauditor.simulate.api.SimulationDtos.BlastRadiusChange;
import com.rbacauditor.simulate.api.SimulationDtos.NewEdgeInput;
import com.rbacauditor.simulate.api.SimulationDtos.SimulatedEdge;
import com.rbacauditor.simulate.api.SimulationDtos.SimulationRequest;
import com.rbacauditor.simulate.api.SimulationDtos.SimulationResponse;
import com.rbacauditor.snapshot.api.SnapshotDtos.FindingDto;
import com.rbacauditor.snapshot.api.SnapshotDtos.GraphEdgeDto;
import com.rbacauditor.snapshot.api.SnapshotDtos.GraphResponse;
import com.rbacauditor.snapshot.service.SnapshotService;
import com.rbacauditor.workspace.service.WorkspaceAccessService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Ephemeral what-if analysis. Nothing is persisted: the baseline graph is loaded from the
 * snapshot, edges are removed/added in memory, and the full analyzer runs again.
 */
@Service
public class SimulationService {

    private final WorkspaceAccessService workspaceAccessService;
    private final SnapshotService snapshotService;
    private final FindingRepository findingRepository;
    private final GraphAnalyzer graphAnalyzer;

    public SimulationService(WorkspaceAccessService workspaceAccessService,
                             SnapshotService snapshotService,
                             FindingRepository findingRepository,
                             GraphAnalyzer graphAnalyzer) {
        this.workspaceAccessService = workspaceAccessService;
        this.snapshotService = snapshotService;
        this.findingRepository = findingRepository;
        this.graphAnalyzer = graphAnalyzer;
    }

    @Transactional(readOnly = true)
    public SimulationResponse simulate(UUID snapshotId, UUID userId, SimulationRequest request) {
        workspaceAccessService.requireSnapshot(snapshotId, userId);

        GraphData baselineGraph = snapshotService.loadGraphData(snapshotId);
        GraphResponse graphView = snapshotService.getGraph(snapshotId, userId);
        Map<String, GraphNodeData> nodeIndex = baselineGraph.nodeIndex();

        List<FindingDto> baselineFindings = FindingDto.sorted(
                findingRepository.findBySnapshotId(snapshotId).stream().map(FindingDto::from).toList());
        AnalysisResult baselineAnalysis = graphAnalyzer.analyze(baselineGraph);

        // --- Resolve removed edges by database id, scoped to this snapshot ---
        Map<Long, GraphEdgeDto> edgeById = new HashMap<>();
        for (GraphEdgeDto edge : graphView.edges()) {
            edgeById.put(edge.id(), edge);
        }
        LinkedHashSet<Long> removedIds = new LinkedHashSet<>();
        Set<String> removedTriples = new HashSet<>();
        if (request != null && request.removedEdgeIds() != null) {
            for (Long edgeId : request.removedEdgeIds()) {
                if (edgeId == null) {
                    throw ApiException.badRequest("removedEdgeIds must not contain null values.");
                }
                GraphEdgeDto edge = edgeById.get(edgeId);
                if (edge == null) {
                    throw ApiException.badRequest("Edge " + edgeId + " does not belong to this snapshot.");
                }
                if (removedIds.add(edgeId)) {
                    removedTriples.add(tripleKey(edge.source(), edge.target(), edge.edgeType().name()));
                }
            }
        }

        List<GraphEdgeData> simulatedEdges = new ArrayList<>();
        for (GraphEdgeData edge : baselineGraph.edges()) {
            if (!removedTriples.contains(edge.triple())) {
                simulatedEdges.add(edge);
            }
        }

        // --- Validate and add optional edges ---
        Set<String> presentTriples = new HashSet<>();
        for (GraphEdgeData edge : simulatedEdges) {
            presentTriples.add(edge.triple());
        }
        List<SimulatedEdge> addedEdges = new ArrayList<>();
        if (request != null && request.addedEdges() != null) {
            for (NewEdgeInput input : request.addedEdges()) {
                if (input == null || input.source() == null || input.target() == null || input.edgeType() == null) {
                    throw ApiException.badRequest("Each added edge requires source, target and edgeType.");
                }
                String source = input.source().trim();
                String target = input.target().trim();
                if (!nodeIndex.containsKey(source) || !nodeIndex.containsKey(target)) {
                    throw ApiException.badRequest("Cannot add edge: unknown node '" + (nodeIndex.containsKey(source) ? target : source) + "'.");
                }
                GraphEdgeData edge = new GraphEdgeData(source, target, input.edgeType());
                if (!presentTriples.add(edge.triple())) {
                    throw ApiException.badRequest("Edge " + source + " -[" + input.edgeType() + "]-> " + target + " already exists.");
                }
                simulatedEdges.add(edge);
                addedEdges.add(new SimulatedEdge(source, target, input.edgeType()));
            }
        }
        if (simulatedEdges.size() > PolicyGraphAssembler.MAX_EDGES) {
            throw ApiException.badRequest("Simulated graph exceeds the limit of " + PolicyGraphAssembler.MAX_EDGES + " edges.");
        }

        GraphData simulatedGraph = new GraphData(baselineGraph.nodes(), simulatedEdges);
        AnalysisResult simulatedAnalysis = graphAnalyzer.analyze(simulatedGraph);
        Instant now = Instant.now();
        List<FindingDto> simulatedFindings = FindingDto.sorted(
                simulatedAnalysis.findings().stream().map(draft -> FindingDto.fromDraft(draft, now)).toList());

        Map<String, FindingDto> baselineByKey = new LinkedHashMap<>();
        for (FindingDto finding : baselineFindings) {
            baselineByKey.put(finding.key(), finding);
        }
        Map<String, FindingDto> simulatedByKey = new LinkedHashMap<>();
        for (FindingDto finding : simulatedFindings) {
            simulatedByKey.put(finding.key(), finding);
        }

        List<FindingDto> resolvedFindings = baselineFindings.stream()
                .filter(finding -> !simulatedByKey.containsKey(finding.key()))
                .toList();
        List<FindingDto> introducedFindings = simulatedFindings.stream()
                .filter(finding -> !baselineByKey.containsKey(finding.key()))
                .toList();
        int persisting = (int) baselineFindings.stream().filter(f -> simulatedByKey.containsKey(f.key())).count();

        // --- Blast radius deltas for identities whose reach changed ---
        Map<String, BlastRadiusEntry> beforeByUser = new HashMap<>();
        for (BlastRadiusEntry entry : baselineAnalysis.blastRadius()) {
            beforeByUser.put(entry.externalId(), entry);
        }
        List<BlastRadiusChange> blastRadiusChanges = new ArrayList<>();
        for (BlastRadiusEntry after : simulatedAnalysis.blastRadius()) {
            BlastRadiusEntry before = beforeByUser.get(after.externalId());
            if (before == null) {
                continue;
            }
            int deltaResources = after.reachableResources() - before.reachableResources();
            int deltaCritical = after.criticalResources() - before.criticalResources();
            if (deltaResources != 0 || deltaCritical != 0) {
                blastRadiusChanges.add(new BlastRadiusChange(
                        after.externalId(),
                        after.label(),
                        before.reachableResources(),
                        after.reachableResources(),
                        deltaResources,
                        before.criticalResources(),
                        after.criticalResources(),
                        deltaCritical
                ));
            }
        }
        blastRadiusChanges.sort(Comparator.comparingInt((BlastRadiusChange c) -> Math.abs(c.deltaResources())).reversed()
                .thenComparing(Comparator.comparingInt((BlastRadiusChange c) -> Math.abs(c.deltaCriticalResources())).reversed())
                .thenComparing(BlastRadiusChange::externalId));

        AnalysisSummary baselineSummary = baselineAnalysis.summary();
        AnalysisSummary simulatedSummary = simulatedAnalysis.summary();

        return new SimulationResponse(
                snapshotId,
                List.copyOf(removedIds),
                List.copyOf(addedEdges),
                baselineSummary,
                simulatedSummary,
                persisting,
                resolvedFindings,
                introducedFindings,
                simulatedFindings,
                List.copyOf(blastRadiusChanges)
        );
    }

    private String tripleKey(String source, String target, String edgeType) {
        return source + "\u0000" + target + "\u0000" + edgeType;
    }
}
