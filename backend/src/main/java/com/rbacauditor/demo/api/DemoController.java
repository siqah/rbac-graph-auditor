package com.rbacauditor.demo.api;

import com.rbacauditor.config.AuthPrincipal;
import com.rbacauditor.demo.api.DemoDtos.DemoLoadResponse;
import com.rbacauditor.demo.service.DemoService;
import com.rbacauditor.snapshot.api.SnapshotDtos.SnapshotDto;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/workspaces/{workspaceId}/snapshots/demo")
public class DemoController {

    private final DemoService demoService;

    public DemoController(DemoService demoService) {
        this.demoService = demoService;
    }

    @PostMapping
    public ResponseEntity<DemoLoadResponse> loadDemo(@PathVariable UUID workspaceId,
                                                     @AuthenticationPrincipal AuthPrincipal principal) {
        List<SnapshotDto> snapshots = demoService.loadIntoWorkspace(workspaceId, principal.userId());
        return ResponseEntity.status(HttpStatus.CREATED).body(new DemoLoadResponse(snapshots));
    }
}
