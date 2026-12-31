package com.rbacauditor.snapshot.api;

import com.rbacauditor.common.PageResponse;
import com.rbacauditor.config.AuthPrincipal;
import com.rbacauditor.snapshot.api.SnapshotDtos.AnalysisResponse;
import com.rbacauditor.snapshot.api.SnapshotDtos.GraphResponse;
import com.rbacauditor.snapshot.api.SnapshotDtos.IngestResponse;
import com.rbacauditor.snapshot.api.SnapshotDtos.SnapshotDto;
import com.rbacauditor.snapshot.service.SnapshotService;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.UUID;

@RestController
@RequestMapping("/api")
public class SnapshotController {

    private final SnapshotService snapshotService;

    public SnapshotController(SnapshotService snapshotService) {
        this.snapshotService = snapshotService;
    }

    @GetMapping("/workspaces/{workspaceId}/snapshots")
    public PageResponse<SnapshotDto> listSnapshots(@PathVariable UUID workspaceId,
                                                   @RequestParam(value = "page", required = false) Integer page,
                                                   @RequestParam(value = "size", required = false) Integer size,
                                                   @AuthenticationPrincipal AuthPrincipal principal) {
        return snapshotService.listSnapshots(workspaceId, principal.userId(), page, size);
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
}
