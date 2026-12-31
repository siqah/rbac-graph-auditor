package com.rbacauditor.audit.api;

import com.rbacauditor.audit.api.AuditDtos.AuditLogDto;
import com.rbacauditor.audit.service.AuditLogService;
import com.rbacauditor.common.PageResponse;
import com.rbacauditor.config.AuthPrincipal;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/workspaces/{workspaceId}/audit-logs")
public class AuditLogController {

    private final AuditLogService auditLogService;

    public AuditLogController(AuditLogService auditLogService) {
        this.auditLogService = auditLogService;
    }

    @GetMapping
    public PageResponse<AuditLogDto> list(@PathVariable UUID workspaceId,
                                          @RequestParam(value = "page", required = false) Integer page,
                                          @RequestParam(value = "size", required = false) Integer size,
                                          @RequestParam(value = "limit", required = false) Integer limit,
                                          @AuthenticationPrincipal AuthPrincipal principal) {
        return auditLogService.list(workspaceId, principal.userId(), page, size, limit);
    }
}
