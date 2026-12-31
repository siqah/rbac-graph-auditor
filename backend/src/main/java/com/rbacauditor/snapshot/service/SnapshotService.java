package com.rbacauditor.snapshot.service;

import com.rbacauditor.snapshot.domain.GraphEdge;
import com.rbacauditor.snapshot.domain.GraphNode;
import com.rbacauditor.snapshot.domain.Snapshot;
import com.rbacauditor.snapshot.repository.GraphEdgeRepository;
import com.rbacauditor.snapshot.repository.GraphNodeRepository;
import com.rbacauditor.snapshot.repository.SnapshotRepository;
import com.rbacauditor.audit.domain.AuditActions;
import com.rbacauditor.audit.service.AuditLogService;
import com.rbacauditor.common.ApiException;
import com.rbacauditor.common.PageResponse;
import com.rbacauditor.common.Pagination;
import com.rbacauditor.finding.domain.Finding;
import com.rbacauditor.finding.repository.FindingRepository;
import com.rbacauditor.graph.AnalysisResult;
import com.rbacauditor.graph.GraphAnalyzer;
import com.rbacauditor.graph.GraphData;
import com.rbacauditor.graph.GraphEdgeData;
import com.rbacauditor.graph.GraphNodeData;
import com.rbacauditor.ingest.ParsedPolicy;
import com.rbacauditor.ingest.PolicyIngestService;
import com.rbacauditor.snapshot.api.SnapshotDtos.AnalysisResponse;
import com.rbacauditor.snapshot.api.SnapshotDtos.FindingDto;
import com.rbacauditor.snapshot.api.SnapshotDtos.GraphEdgeDto;
import com.rbacauditor.snapshot.api.SnapshotDtos.GraphNodeDto;
import com.rbacauditor.snapshot.api.SnapshotDtos.GraphResponse;
import com.rbacauditor.snapshot.api.SnapshotDtos.IngestResponse;
import com.rbacauditor.snapshot.api.SnapshotDtos.SnapshotDto;
import com.rbacauditor.workspace.service.WorkspaceAccessService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class SnapshotService {

    private static final int MAX_LABEL_LENGTH = 80;

    private final SnapshotRepository snapshotRepository;
    private final GraphNodeRepository graphNodeRepository;
    private final GraphEdgeRepository graphEdgeRepository;
    private final FindingRepository findingRepository;
    private final GraphAnalyzer graphAnalyzer;
    private final PolicyIngestService policyIngestService;
    private final WorkspaceAccessService workspaceAccessService;
    private final AuditLogService auditLogService;

    public SnapshotService(SnapshotRepository snapshotRepository,
                           GraphNodeRepository graphNodeRepository,
                           GraphEdgeRepository graphEdgeRepository,
                           FindingRepository findingRepository,
                           GraphAnalyzer graphAnalyzer,
                           PolicyIngestService policyIngestService,
                           WorkspaceAccessService workspaceAccessService,
                           AuditLogService auditLogService) {
        this.snapshotRepository = snapshotRepository;
        this.graphNodeRepository = graphNodeRepository;
        this.graphEdgeRepository = graphEdgeRepository;
        this.findingRepository = findingRepository;
        this.graphAnalyzer = graphAnalyzer;
        this.policyIngestService = policyIngestService;
        this.workspaceAccessService = workspaceAccessService;
        this.auditLogService = auditLogService;
    }

    @Transactional
    public IngestResponse ingest(UUID workspaceId, UUID userId, String label, MultipartFile file, String formatHint) {
        workspaceAccessService.requireEditor(workspaceId, userId);
        if (file == null || file.isEmpty()) {
            throw ApiException.badRequest("Uploaded file is empty.");
        }
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException ex) {
            throw ApiException.badRequest("Could not read the uploaded file.");
        }
        PolicyIngestService.Format format = policyIngestService.detectFormat(
                file.getOriginalFilename(), file.getContentType(), formatHint);
        ParsedPolicy parsed = policyIngestService.parse(bytes, file.getOriginalFilename(), file.getContentType(), formatHint);
        String source = "upload_" + format.name().toLowerCase();
        String cleanedLabel = cleanLabel(label);
        IngestResponse response = persistParsed(workspaceId, cleanedLabel, source, parsed, Instant.now());

        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("label", cleanedLabel);
        metadata.put("source", source);
        metadata.put("format", format.name());
        metadata.put("fileName", file.getOriginalFilename());
        metadata.put("totalNodes", response.snapshot().totalNodes());
        metadata.put("totalEdges", response.snapshot().totalEdges());
        metadata.put("totalFindings", response.summary().totalFindings());
        metadata.put("criticalFindings", response.summary().criticalFindings());
        metadata.put("warningCount", response.warnings().size());
        auditLogService.record(
                workspaceId,
                userId,
                AuditActions.SNAPSHOT_INGESTED,
                "snapshot",
                response.snapshot().id(),
                "Ingested snapshot '" + cleanedLabel + "' (" + response.summary().totalFindings() + " findings).",
                metadata);
        return response;
    }

    /**
     * Persists a parsed graph without an auth check. Used by trusted internal flows (demo
     * seeding) after workspace creation, and by {@link #ingest}.
     */
    @Transactional
    public IngestResponse createSnapshot(UUID workspaceId, String label, String source, ParsedPolicy parsed, Instant createdAt) {
        return persistParsed(workspaceId, cleanLabel(label), source, parsed, createdAt);
    }

    private IngestResponse persistParsed(UUID workspaceId, String label, String source, ParsedPolicy parsed, Instant createdAt) {
        GraphData graph = parsed.graph();
        AnalysisResult analysis = graphAnalyzer.analyze(graph);

        Snapshot snapshot = snapshotRepository.save(new Snapshot(
                workspaceId, label, graph.nodes().size(), graph.edges().size(), source, createdAt));

        List<GraphNode> nodeEntities = new ArrayList<>(graph.nodes().size());
        for (GraphNodeData node : graph.nodes()) {
            nodeEntities.add(new GraphNode(snapshot.getId(), node));
        }
        graphNodeRepository.saveAll(nodeEntities);

        Map<String, UUID> nodeIdsByExternalId = new HashMap<>();
        for (GraphNode node : nodeEntities) {
            nodeIdsByExternalId.put(node.getExternalId(), node.getId());
        }

        List<GraphEdge> edgeEntities = new ArrayList<>(graph.edges().size());
        for (GraphEdgeData edge : graph.edges()) {
            edgeEntities.add(new GraphEdge(
                    snapshot.getId(),
                    nodeIdsByExternalId.get(edge.source()),
                    nodeIdsByExternalId.get(edge.target()),
                    edge.edgeType()));
        }
        graphEdgeRepository.saveAll(edgeEntities);

        Instant findingCreatedAt = Instant.now();
        List<Finding> findings = analysis.findings().stream()
                .map(draft -> new Finding(snapshot.getId(), draft, findingCreatedAt))
                .toList();
        findingRepository.saveAll(findings);

        return new IngestResponse(SnapshotDto.from(snapshot), parsed.warnings(), analysis.summary());
    }

    @Transactional(readOnly = true)
    public PageResponse<SnapshotDto> listSnapshots(UUID workspaceId, UUID userId, Integer page, Integer size) {
        workspaceAccessService.requireWorkspace(workspaceId, userId);
        return PageResponse.from(snapshotRepository
                .findByWorkspaceIdOrderByCreatedAtDesc(workspaceId, Pagination.pageable(page, size))
                .map(SnapshotDto::from));
    }

    @Transactional(readOnly = true)
    public SnapshotDto getSnapshot(UUID snapshotId, UUID userId) {
        return SnapshotDto.from(workspaceAccessService.requireSnapshot(snapshotId, userId));
    }

    @Transactional(readOnly = true)
    public GraphResponse getGraph(UUID snapshotId, UUID userId) {
        workspaceAccessService.requireSnapshot(snapshotId, userId);
        List<GraphNode> nodes = graphNodeRepository.findBySnapshotId(snapshotId);
        List<GraphEdge> edges = graphEdgeRepository.findBySnapshotId(snapshotId);
        Map<UUID, String> externalIds = new HashMap<>();
        List<GraphNodeDto> nodeDtos = new ArrayList<>();
        for (GraphNode node : nodes) {
            externalIds.put(node.getId(), node.getExternalId());
            nodeDtos.add(new GraphNodeDto(node.getExternalId(), node.getNodeType(), node.getSensitivity(), node.getLabel()));
        }
        nodeDtos.sort(Comparator.comparing(GraphNodeDto::externalId));

        List<GraphEdgeDto> edgeDtos = new ArrayList<>();
        for (GraphEdge edge : edges) {
            String source = externalIds.get(edge.getSourceNodeId());
            String target = externalIds.get(edge.getTargetNodeId());
            if (source != null && target != null) {
                edgeDtos.add(new GraphEdgeDto(edge.getId(), source, target, edge.getEdgeType()));
            }
        }
        edgeDtos.sort(Comparator.comparing(GraphEdgeDto::source)
                .thenComparing(GraphEdgeDto::target)
                .thenComparing(e -> e.edgeType().name()));
        return new GraphResponse(snapshotId, nodeDtos, edgeDtos);
    }

    @Transactional(readOnly = true)
    public AnalysisResponse getAnalysis(UUID snapshotId, UUID userId) {
        Snapshot snapshot = workspaceAccessService.requireSnapshot(snapshotId, userId);
        GraphData graph = loadGraphData(snapshotId);
        AnalysisResult analysis = graphAnalyzer.analyze(graph);
        List<FindingDto> findings = FindingDto.sorted(
                findingRepository.findBySnapshotId(snapshotId).stream().map(FindingDto::from).toList());
        return new AnalysisResponse(SnapshotDto.from(snapshot), analysis.summary(), findings, analysis.blastRadius());
    }

    /**
     * Rebuilds the canonical graph view from normalized rows. Callers are responsible for
     * authorization and tenancy checks.
     */
    @Transactional(readOnly = true)
    public GraphData loadGraphData(UUID snapshotId) {
        List<GraphNode> nodes = graphNodeRepository.findBySnapshotId(snapshotId);
        List<GraphEdge> edges = graphEdgeRepository.findBySnapshotId(snapshotId);
        Map<UUID, String> externalIds = new HashMap<>();
        List<GraphNodeData> nodeData = new ArrayList<>();
        for (GraphNode node : nodes) {
            externalIds.put(node.getId(), node.getExternalId());
            nodeData.add(node.toData());
        }
        List<GraphEdgeData> edgeData = new ArrayList<>();
        for (GraphEdge edge : edges) {
            String source = externalIds.get(edge.getSourceNodeId());
            String target = externalIds.get(edge.getTargetNodeId());
            if (source != null && target != null) {
                edgeData.add(new GraphEdgeData(source, target, edge.getEdgeType()));
            }
        }
        return new GraphData(nodeData, edgeData);
    }

    private String cleanLabel(String label) {
        if (label == null || label.isBlank()) {
            throw ApiException.badRequest("Snapshot label is required.");
        }
        String cleaned = label.trim();
        if (cleaned.length() > MAX_LABEL_LENGTH) {
            throw ApiException.badRequest("Snapshot label must be at most " + MAX_LABEL_LENGTH + " characters.");
        }
        return cleaned;
    }
}
