package com.rbacauditor.demo;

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

    public DemoService(DemoDataFactory demoDataFactory,
                       SnapshotService snapshotService,
                       WorkspaceAccessService workspaceAccessService) {
        this.demoDataFactory = demoDataFactory;
        this.snapshotService = snapshotService;
        this.workspaceAccessService = workspaceAccessService;
    }

    /** Seeds the demo pair into an existing workspace (caller must be a workspace member). */
    @Transactional
    public List<SnapshotDto> loadIntoWorkspace(UUID workspaceId, UUID userId) {
        workspaceAccessService.requireWorkspace(workspaceId, userId);
        return seedSnapshots(workspaceId);
    }

    /**
     * Creates the baseline and post-change snapshots. Used for brand-new demo workspaces
     * during demo login/registration, so no membership check is needed here.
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
