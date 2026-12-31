package com.rbacauditor.evidence.service;

import com.rbacauditor.audit.domain.AuditActions;
import com.rbacauditor.audit.service.AuditLogService;
import com.rbacauditor.auth.domain.AppUser;
import com.rbacauditor.auth.repository.AppUserRepository;
import com.rbacauditor.common.ApiException;
import com.rbacauditor.evidence.api.EvidenceDtos.EvidenceActor;
import com.rbacauditor.evidence.api.EvidenceDtos.EvidenceCsv;
import com.rbacauditor.evidence.api.EvidenceDtos.EvidenceReport;
import com.rbacauditor.evidence.api.EvidenceDtos.EvidenceWorkspace;
import com.rbacauditor.graph.PathEdge;
import com.rbacauditor.graph.PathNode;
import com.rbacauditor.snapshot.domain.Snapshot;
import com.rbacauditor.snapshot.api.SnapshotDtos.AnalysisResponse;
import com.rbacauditor.snapshot.api.SnapshotDtos.FindingDto;
import com.rbacauditor.snapshot.service.SnapshotService;
import com.rbacauditor.workspace.domain.Workspace;
import com.rbacauditor.workspace.service.WorkspaceAccessService;
import com.rbacauditor.workspace.domain.WorkspaceMember;
import com.rbacauditor.workspace.repository.WorkspaceRepository;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.io.StringWriter;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Builds audit-ready evidence packs for a snapshot. The JSON report powers the printable
 * evidence view; the CSV export lists one row per finding with its full proof path and
 * records an {@code evidence.exported} audit entry.
 */
@Service
public class EvidenceService {

    private static final List<String> CSV_HEADERS = List.of(
            "workspace_id",
            "workspace_name",
            "snapshot_id",
            "snapshot_label",
            "snapshot_created_at",
            "snapshot_source",
            "generated_at",
            "generated_by",
            "finding_id",
            "finding_key",
            "finding_type",
            "severity",
            "title",
            "source_external_id",
            "target_external_id",
            "path_nodes",
            "proof_path",
            "description"
    );

    private final WorkspaceAccessService workspaceAccessService;
    private final WorkspaceRepository workspaceRepository;
    private final AppUserRepository userRepository;
    private final SnapshotService snapshotService;
    private final AuditLogService auditLogService;

    public EvidenceService(WorkspaceAccessService workspaceAccessService,
                           WorkspaceRepository workspaceRepository,
                           AppUserRepository userRepository,
                           SnapshotService snapshotService,
                           AuditLogService auditLogService) {
        this.workspaceAccessService = workspaceAccessService;
        this.workspaceRepository = workspaceRepository;
        this.userRepository = userRepository;
        this.snapshotService = snapshotService;
        this.auditLogService = auditLogService;
    }

    @Transactional(readOnly = true)
    public EvidenceReport generate(UUID snapshotId, UUID userId) {
        Snapshot snapshot = workspaceAccessService.requireSnapshot(snapshotId, userId);
        WorkspaceMember member = workspaceAccessService.requireWorkspace(snapshot.getWorkspaceId(), userId);
        Workspace workspace = workspaceRepository.findById(snapshot.getWorkspaceId())
                .orElseThrow(() -> ApiException.notFound("Snapshot not found"));
        AppUser actor = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.unauthorized("Session is no longer valid."));
        AnalysisResponse analysis = snapshotService.getAnalysis(snapshotId, userId);
        return new EvidenceReport(
                Instant.now(),
                new EvidenceWorkspace(workspace.getId(), workspace.getName()),
                new EvidenceActor(actor.getId(), actor.getEmail(), actor.getDisplayName(), member.getRole()),
                analysis.snapshot(),
                analysis.summary(),
                analysis.findings(),
                analysis.blastRadius()
        );
    }

    @Transactional
    public EvidenceCsv exportCsv(UUID snapshotId, UUID userId) {
        EvidenceReport report = generate(snapshotId, userId);
        String content = renderCsv(report);
        String fileName = buildFileName(report.snapshot().id(), report.snapshot().label());

        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("format", "csv");
        metadata.put("snapshotLabel", report.snapshot().label());
        metadata.put("findingCount", report.findings().size());
        metadata.put("rowCount", report.findings().size());
        metadata.put("fileName", fileName);
        auditLogService.record(
                report.workspace().id(),
                userId,
                AuditActions.EVIDENCE_EXPORTED,
                "snapshot",
                snapshotId,
                "Exported evidence CSV for snapshot '" + report.snapshot().label() + "' ("
                        + report.findings().size() + " finding"
                        + (report.findings().size() == 1 ? "" : "s") + ").",
                metadata);
        return new EvidenceCsv(fileName, content, report.findings().size());
    }

    private String renderCsv(EvidenceReport report) {
        StringWriter writer = new StringWriter();
        CSVFormat format = CSVFormat.DEFAULT.builder()
                .setRecordSeparator("\r\n")
                .get();
        try (CSVPrinter printer = new CSVPrinter(writer, format)) {
            printer.printRecord(CSV_HEADERS);
            for (FindingDto finding : report.findings()) {
                List<String> row = new ArrayList<>(CSV_HEADERS.size());
                row.add(report.workspace().id().toString());
                row.add(report.workspace().name());
                row.add(report.snapshot().id().toString());
                row.add(report.snapshot().label());
                row.add(report.snapshot().createdAt().toString());
                row.add(report.snapshot().source());
                row.add(report.generatedAt().toString());
                row.add(report.generatedBy().email());
                row.add(finding.id().toString());
                row.add(finding.key());
                row.add(finding.findingType().name());
                row.add(finding.severity().name());
                row.add(finding.title());
                row.add(finding.sourceExternalId());
                row.add(finding.targetExternalId() == null ? "" : finding.targetExternalId());
                row.add(nodeTrail(finding));
                row.add(proofPath(finding));
                row.add(finding.description());
                printer.printRecord(row);
            }
            printer.flush();
        } catch (IOException ex) {
            throw new IllegalStateException("Could not render evidence CSV.", ex);
        }
        return writer.toString();
    }

    private String nodeTrail(FindingDto finding) {
        List<String> nodes = new ArrayList<>();
        for (PathNode node : finding.path().nodes()) {
            nodes.add(node.externalId());
        }
        return String.join(" -> ", nodes);
    }

    private String proofPath(FindingDto finding) {
        Map<String, String> labels = new HashMap<>();
        for (PathNode node : finding.path().nodes()) {
            labels.put(node.externalId(), node.label());
        }
        List<String> hops = new ArrayList<>();
        for (PathEdge edge : finding.path().edges()) {
            String source = describeEndpoint(edge.source(), labels);
            String target = describeEndpoint(edge.target(), labels);
            hops.add(source + " -[" + edge.edgeType().name() + "]-> " + target);
        }
        return String.join("; ", hops);
    }

    private String describeEndpoint(String externalId, Map<String, String> labels) {
        String label = labels.get(externalId);
        if (label == null || label.isBlank() || label.equals(externalId)) {
            return externalId;
        }
        return externalId + " (" + label + ")";
    }

    static String buildFileName(UUID snapshotId, String label) {
        String slug = label == null ? "" : label.toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-+|-+$", "");
        if (slug.length() > 40) {
            slug = slug.substring(0, 40).replaceAll("-+$", "");
        }
        String id = snapshotId.toString().substring(0, 8);
        return slug.isEmpty() ? "evidence-" + id + ".csv" : "evidence-" + slug + "-" + id + ".csv";
    }
}
