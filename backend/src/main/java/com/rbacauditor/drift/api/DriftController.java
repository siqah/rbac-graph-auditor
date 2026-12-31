package com.rbacauditor.drift.api;

import com.rbacauditor.config.AuthPrincipal;
import com.rbacauditor.drift.api.DriftDtos.DriftReport;
import com.rbacauditor.drift.service.DriftService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/workspaces/{workspaceId}/drift")
public class DriftController {

    private final DriftService driftService;

    public DriftController(DriftService driftService) {
        this.driftService = driftService;
    }

    @GetMapping
    public DriftReport compare(@PathVariable UUID workspaceId,
                               @RequestParam("base") UUID baseId,
                               @RequestParam("compare") UUID compareId,
                               @AuthenticationPrincipal AuthPrincipal principal) {
        return driftService.compare(workspaceId, baseId, compareId, principal.userId());
    }
}
