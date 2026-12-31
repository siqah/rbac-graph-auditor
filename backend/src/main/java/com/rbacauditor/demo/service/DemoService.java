package com.rbacauditor.demo.service;

import com.rbacauditor.audit.domain.AuditActions;
import com.rbacauditor.audit.service.AuditLogService;
import com.rbacauditor.common.ApiException;
import com.rbacauditor.config.AppProperties;
import com.rbacauditor.demo.service.DemoDataFactory.DemoDataset;
import com.rbacauditor.snapshot.api.SnapshotDtos.IngestResponse;
import com.rbacauditor.snapshot.api.SnapshotDtos.SnapshotDto;
import com.rbacauditor.snapshot.service.SnapshotService;
import com.rbacauditor.workspace.service.WorkspaceAccessService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class DemoService {

    private static final DateTimeFormatter DATE = DateTimeFormatter.ISO_LOCAL_DATE.withZone(ZoneOffset.UTC);

    private final DemoDataFactory demoDataFactory;
    private final SnapshotService snapshotService;
    private final WorkspaceAccessService workspaceAccessService;
    private final AuditLogService auditLogService;
    private final AppProperties properties;

    public DemoService(DemoDataFactory demoDataFactory,
                       SnapshotService snapshotService,
                       WorkspaceAccessService workspaceAccessService,
                       AuditLogService auditLogService,
                       AppProperties properties) {
        this.demoDataFactory = demoDataFactory;
        this.snapshotService = snapshotService;
        this.workspaceAccessService = workspaceAccessService;
        this.auditLogService = auditLogService;
        this.properties = properties;
    }

    /**
     * Seeds the baseline and post-change demo snapshots into an existing workspace.
     * The caller must be a workspace member and demo mode must be enabled.
     */
    @Transactional
    public List<SnapshotDto> loadIntoWorkspace(UUID workspaceId, UUID userId) {
        if (properties.demo() == null || !properties.demo().enabled()) {
            throw ApiException.forbidden("Demo mode is disabled.");
        }
        workspaceAccessService.requireEditor(workspaceId, userId);
        List<SnapshotDto> seeded = seedSnapshots(workspaceId);
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("snapshotIds", seeded.stream().map(item -> item.id().toString()).toList());
        metadata.put("labels", seeded.stream().map(SnapshotDto::label).toList());
        auditLogService.record(
                workspaceId,
                userId,
                AuditActions.SNAPSHOT_DEMO_LOADED,
                "snapshot",
                seeded.isEmpty() ? null : seeded.get(0).id(),
                "Loaded " + seeded.size() + " demo snapshot" + (seeded.size() == 1 ? "" : "s") + ".",
                metadata);
        return seeded;
    }

    /**
     * Creates the baseline and post-change snapshots for a newly provisioned demo workspace
     * during demo login or registration. No membership check is required at this point.
     */
    @Transactional
    public List<SnapshotDto> seedSnapshots(UUID workspaceId) {
        DemoDataset dataset = demoDataFactory.create();
        Instant now = Instant.now();
        Instant baselineAt = now.minus(DemoDataFactory.BASELINE_AGE_DAYS, ChronoUnit.DAYS);

        IngestResponse baseline = snapshotService.createSnapshot(
                workspaceId,
                "prod-" + DATE.format(baselineAt) + " (baseline)",
                "demo",
                dataset.baseline(),
                baselineAt);
        IngestResponse current = snapshotService.createSnapshot(
                workspaceId,
                "prod-" + DATE.format(now) + " (post-change)",
                "demo",
                dataset.current(),
                now);

        // Return newest first, matching the snapshots listing endpoint.
        return List.of(current.snapshot(), baseline.snapshot());
    }
}
