package com.rbacauditor.demo;

import com.rbacauditor.common.ApiException;
import com.rbacauditor.config.AppProperties;
import com.rbacauditor.demo.DemoDataFactory.DemoDataset;
import com.rbacauditor.snapshot.SnapshotDtos.IngestResponse;
import com.rbacauditor.snapshot.SnapshotDtos.SnapshotDto;
import com.rbacauditor.snapshot.SnapshotService;
import com.rbacauditor.workspace.WorkspaceAccessService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

@Service
public class DemoService {

    private static final DateTimeFormatter DATE = DateTimeFormatter.ISO_LOCAL_DATE.withZone(ZoneOffset.UTC);

    private final DemoDataFactory demoDataFactory;
    private final SnapshotService snapshotService;
    private final WorkspaceAccessService workspaceAccessService;
    private final AppProperties properties;

    public DemoService(DemoDataFactory demoDataFactory,
                       SnapshotService snapshotService,
                       WorkspaceAccessService workspaceAccessService,
                       AppProperties properties) {
        this.demoDataFactory = demoDataFactory;
        this.snapshotService = snapshotService;
        this.workspaceAccessService = workspaceAccessService;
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
        workspaceAccessService.requireWorkspace(workspaceId, userId);
        return seedSnapshots(workspaceId);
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
