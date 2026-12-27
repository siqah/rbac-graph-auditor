package com.rbacauditor.snapshot;

import com.rbacauditor.config.AuthPrincipal;
import com.rbacauditor.demo.DemoService;
import com.rbacauditor.simulate.SimulationDtos.SimulationRequest;
import com.rbacauditor.simulate.SimulationDtos.SimulationResponse;
import com.rbacauditor.simulate.SimulationService;
import com.rbacauditor.snapshot.SnapshotDtos.AnalysisResponse;
import com.rbacauditor.snapshot.SnapshotDtos.DemoLoadResponse;
import com.rbacauditor.snapshot.SnapshotDtos.GraphResponse;
import com.rbacauditor.snapshot.SnapshotDtos.IngestResponse;
import com.rbacauditor.snapshot.SnapshotDtos.SnapshotDto;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class SnapshotController {

    private final SnapshotService snapshotService;
    private final DemoService demoService;
    private final SimulationService simulationService;

    public SnapshotController(SnapshotService snapshotService, DemoService demoService, SimulationService simulationService) {
        this.snapshotService = snapshotService;
        this.demoService = demoService;
        this.simulationService = simulationService;
    }

    @GetMapping("/workspaces/{workspaceId}/snapshots")
    public List<SnapshotDto> listSnapshots(@PathVariable UUID workspaceId,
                                           @AuthenticationPrincipal AuthPrincipal principal) {
        return snapshotService.listSnapshots(workspaceId, principal.userId());
    }

    @PostMapping(value = "/workspaces/{workspaceId}/snapshots", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<IngestResponse> ingest(@PathVariable UUID workspaceId,
                                                 @RequestParam("file") MultipartFile file,
                                                 @RequestParam("label") String label,
                                                 @RequestParam(value = "format", required = false) String format,
                                                 @AuthenticationPrincipal AuthPrincipal principal) {
        IngestResponse response = snapshotService.ingest(workspaceId, principal.userId(), label, file, format);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @PostMapping("/workspaces/{workspaceId}/snapshots/demo")
    public ResponseEntity<DemoLoadResponse> loadDemo(@PathVariable UUID workspaceId,
                                                     @AuthenticationPrincipal AuthPrincipal principal) {
        List<SnapshotDto> snapshots = demoService.loadIntoWorkspace(workspaceId, principal.userId());
        return ResponseEntity.status(HttpStatus.CREATED).body(new DemoLoadResponse(snapshots));
    }

    @GetMapping("/snapshots/{snapshotId}")
    public SnapshotDto getSnapshot(@PathVariable UUID snapshotId,
                                   @AuthenticationPrincipal AuthPrincipal principal) {
        return snapshotService.getSnapshot(snapshotId, principal.userId());
    }

    @GetMapping("/snapshots/{snapshotId}/graph")
    public GraphResponse getGraph(@PathVariable UUID snapshotId,
                                  @AuthenticationPrincipal AuthPrincipal principal) {
        return snapshotService.getGraph(snapshotId, principal.userId());
    }

    @GetMapping("/snapshots/{snapshotId}/analysis")
    public AnalysisResponse getAnalysis(@PathVariable UUID snapshotId,
                                        @AuthenticationPrincipal AuthPrincipal principal) {
        return snapshotService.getAnalysis(snapshotId, principal.userId());
    }

    @PostMapping("/snapshots/{snapshotId}/simulate")
    public SimulationResponse simulate(@PathVariable UUID snapshotId,
                                       @RequestBody(required = false) SimulationRequest request,
                                       @AuthenticationPrincipal AuthPrincipal principal) {
        return simulationService.simulate(snapshotId, principal.userId(), request);
    }
}
