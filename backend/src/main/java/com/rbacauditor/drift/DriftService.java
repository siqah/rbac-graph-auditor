package com.rbacauditor.drift;

import com.rbacauditor.common.ApiException;
import com.rbacauditor.drift.DriftDtos.ChangedNode;
import com.rbacauditor.drift.DriftDtos.DriftEdge;
import com.rbacauditor.drift.DriftDtos.DriftFinding;
import com.rbacauditor.drift.DriftDtos.DriftNode;
import com.rbacauditor.drift.DriftDtos.DriftReport;
import com.rbacauditor.drift.DriftDtos.DriftSummary;
import com.rbacauditor.drift.GraphDiffCalculator.GraphDiff;
import com.rbacauditor.finding.Finding;
import com.rbacauditor.finding.FindingRepository;
import com.rbacauditor.graph.FindingType;
import com.rbacauditor.graph.GraphData;
import com.rbacauditor.graph.Severity;
import com.rbacauditor.snapshot.Snapshot;
import com.rbacauditor.snapshot.SnapshotDtos.FindingDto;
import com.rbacauditor.snapshot.SnapshotDtos.SnapshotDto;
import com.rbacauditor.snapshot.SnapshotRepository;
import com.rbacauditor.snapshot.SnapshotService;
import com.rbacauditor.workspace.WorkspaceAccessService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class DriftService {

    private final WorkspaceAccessService workspaceAccessService;
    private final SnapshotRepository snapshotRepository;
    private final SnapshotService snapshotService;
    private final FindingRepository findingRepository;

    public DriftService(WorkspaceAccessService workspaceAccessService,
                        SnapshotRepository snapshotRepository,
                        SnapshotService snapshotService,
                        FindingRepository findingRepository) {
        this.workspaceAccessService = workspaceAccessService;
        this.snapshotRepository = snapshotRepository;
        this.snapshotService = snapshotService;
        this.findingRepository = findingRepository;
    }

    @Transactional(readOnly = true)
    public DriftReport compare(UUID workspaceId, UUID baseId, UUID compareId, UUID userId) {
        workspaceAccessService.requireWorkspace(workspaceId, userId);
        return compareSnapshots(workspaceId, baseId, compareId);
    }

    /**
     * Computes drift for two snapshots in the same workspace without a membership check.
     * Callers are trusted internal flows (for example connector syncs) that have already
     * resolved the workspace/connector ownership.
     */
    @Transactional(readOnly = true)
    public DriftReport compareSnapshots(UUID workspaceId, UUID baseId, UUID compareId) {
        Snapshot base = requireSnapshotInWorkspace(baseId, workspaceId, "Base snapshot");
        Snapshot compare = requireSnapshotInWorkspace(compareId, workspaceId, "Compare snapshot");

        GraphData baseGraph = snapshotService.loadGraphData(baseId);
        GraphData compareGraph = snapshotService.loadGraphData(compareId);
        GraphDiff diff = GraphDiffCalculator.diff(baseGraph, compareGraph);

        List<FindingDto> baseFindings = loadFindings(baseId);
        List<FindingDto> compareFindings = loadFindings(compareId);

        Map<String, FindingDto> baseByKey = new LinkedHashMap<>();
        for (FindingDto finding : baseFindings) {
            baseByKey.put(finding.key(), finding);
        }
        Map<String, FindingDto> compareByKey = new LinkedHashMap<>();
        for (FindingDto finding : compareFindings) {
            compareByKey.put(finding.key(), finding);
        }

        Map<String, DriftEdge> addedEdgeIndex = new LinkedHashMap<>();
        for (DriftEdge edge : diff.addedEdges()) {
            addedEdgeIndex.put(edge.key(), edge);
        }
        Map<String, DriftEdge> removedEdgeIndex = new LinkedHashMap<>();
        for (DriftEdge edge : diff.removedEdges()) {
            removedEdgeIndex.put(edge.key(), edge);
        }

        List<DriftFinding> newFindings = new ArrayList<>();
        int newEscalationPaths = 0;
        int newCriticalEscalationPaths = 0;
        int newHighEscalationPaths = 0;
        int newCycles = 0;
        int newShadowAdmins = 0;
        int newCriticalFindings = 0;
        for (FindingDto finding : compareFindings) {
            if (baseByKey.containsKey(finding.key())) {
                continue;
            }
            newFindings.add(new DriftFinding(finding, triggeringEdges(finding, addedEdgeIndex)));
            if (finding.severity() == Severity.CRITICAL) {
                newCriticalFindings++;
            }
            switch (finding.findingType()) {
                case ESCALATION_PATH -> {
                    newEscalationPaths++;
                    if (finding.severity() == Severity.CRITICAL) {
                        newCriticalEscalationPaths++;
                    } else if (finding.severity() == Severity.HIGH) {
                        newHighEscalationPaths++;
                    }
                }
                case CYCLE -> newCycles++;
                case SHADOW_ADMIN -> newShadowAdmins++;
            }
        }

        List<DriftFinding> resolvedFindings = new ArrayList<>();
        int resolvedEscalationPaths = 0;
        int resolvedCycles = 0;
        int resolvedShadowAdmins = 0;
        int resolvedCriticalFindings = 0;
        for (FindingDto finding : baseFindings) {
            if (compareByKey.containsKey(finding.key())) {
                continue;
            }
            resolvedFindings.add(new DriftFinding(finding, triggeringEdges(finding, removedEdgeIndex)));
            if (finding.severity() == Severity.CRITICAL) {
                resolvedCriticalFindings++;
            }
            switch (finding.findingType()) {
                case ESCALATION_PATH -> resolvedEscalationPaths++;
                case CYCLE -> resolvedCycles++;
                case SHADOW_ADMIN -> resolvedShadowAdmins++;
            }
        }

        int persisting = 0;
        for (String key : baseByKey.keySet()) {
            if (compareByKey.containsKey(key)) {
                persisting++;
            }
        }

        DriftSummary summary = new DriftSummary(
                diff.addedNodes().size(),
                diff.removedNodes().size(),
                diff.changedNodes().size(),
                diff.addedEdges().size(),
                diff.removedEdges().size(),
                newFindings.size(),
                resolvedFindings.size(),
                persisting,
                newEscalationPaths,
                newCriticalEscalationPaths,
                newHighEscalationPaths,
                newCycles,
                newShadowAdmins,
                resolvedEscalationPaths,
                resolvedCycles,
                resolvedShadowAdmins,
                newCriticalFindings,
                resolvedCriticalFindings
        );

        return new DriftReport(
                SnapshotDto.from(base),
                SnapshotDto.from(compare),
                summary,
                diff.addedNodes(),
                diff.removedNodes(),
                diff.changedNodes(),
                diff.addedEdges(),
                diff.removedEdges(),
                List.copyOf(newFindings),
                List.copyOf(resolvedFindings)
        );
    }

    private Snapshot requireSnapshotInWorkspace(UUID snapshotId, UUID workspaceId, String label) {
        return snapshotRepository.findById(snapshotId)
                .filter(snapshot -> snapshot.getWorkspaceId().equals(workspaceId))
                .orElseThrow(() -> ApiException.notFound(label + " not found in workspace"));
    }

    private List<FindingDto> loadFindings(UUID snapshotId) {
        List<Finding> findings = findingRepository.findBySnapshotId(snapshotId);
        return FindingDto.sorted(findings.stream().map(FindingDto::from).toList());
    }

    /**
     * Intersects a finding's ordered proof edges with the set of added/removed edges.
     * Output order follows the finding's path so the first triggering edge is the earliest hop.
     */
    private List<DriftEdge> triggeringEdges(FindingDto finding, Map<String, DriftEdge> changedEdges) {
        if (changedEdges.isEmpty() || finding.path().edges().isEmpty()) {
            return List.of();
        }
        Set<String> pathEdgeKeys = new HashSet<>();
        for (var edge : finding.path().edges()) {
            pathEdgeKeys.add(GraphDiffCalculator.edgeKey(edge.source(), edge.target(), edge.edgeType()));
        }
        List<DriftEdge> matching = new ArrayList<>();
        for (DriftEdge edge : changedEdges.values()) {
            if (pathEdgeKeys.contains(edge.key())) {
                matching.add(edge);
            }
        }
        return List.copyOf(matching);
    }
}
