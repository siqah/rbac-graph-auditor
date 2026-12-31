package com.rbacauditor.audit.service;

import com.rbacauditor.audit.domain.AuditLog;
import com.rbacauditor.audit.repository.AuditLogRepository;
import com.rbacauditor.audit.api.AuditDtos.AuditLogDto;
import com.rbacauditor.auth.domain.AppUser;
import com.rbacauditor.auth.repository.AppUserRepository;
import com.rbacauditor.common.ApiException;
import com.rbacauditor.common.PageResponse;
import com.rbacauditor.common.Pagination;
import com.rbacauditor.workspace.service.WorkspaceAccessService;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@Service
public class AuditLogService {

    private final AuditLogRepository auditLogRepository;
    private final AppUserRepository userRepository;
    private final WorkspaceAccessService workspaceAccessService;

    public AuditLogService(AuditLogRepository auditLogRepository,
                           AppUserRepository userRepository,
                           WorkspaceAccessService workspaceAccessService) {
        this.auditLogRepository = auditLogRepository;
        this.userRepository = userRepository;
        this.workspaceAccessService = workspaceAccessService;
    }

    /**
     * Appends an audit entry. When called from a transactional service method the entry
     * participates in that transaction; standalone callers (for example a failed provider
     * sync) still persist through the repository's own transaction.
     */
    public AuditLog record(UUID workspaceId,
                           UUID actorUserId,
                           String action,
                           String entityType,
                           UUID entityId,
                           String summary,
                           Map<String, Object> metadata) {
        if (workspaceId == null) {
            throw new IllegalArgumentException("workspaceId is required for audit logs");
        }
        String actorLabel = resolveActorLabel(actorUserId);
        String safeSummary = summary == null || summary.isBlank()
                ? action
                : truncate(summary.trim(), 500);
        Map<String, Object> safeMetadata = metadata == null
                ? new LinkedHashMap<>()
                : new LinkedHashMap<>(metadata);
        AuditLog entry = new AuditLog(
                workspaceId,
                actorUserId,
                actorLabel,
                truncate(action, 64),
                truncate(entityType, 40),
                entityId,
                safeSummary,
                safeMetadata,
                Instant.now());
        return auditLogRepository.save(entry);
    }

    @Transactional(readOnly = true)
    public PageResponse<AuditLogDto> list(UUID workspaceId, UUID userId, Integer page, Integer size, Integer limit) {
        workspaceAccessService.requireWorkspace(workspaceId, userId);
        if (size == null && limit != null && (limit < 1 || limit > Pagination.MAX_SIZE)) {
            throw ApiException.badRequest("limit must be between 1 and " + Pagination.MAX_SIZE + ".");
        }
        Pageable pageable = Pagination.pageable(page, size != null ? size : limit);
        return PageResponse.from(auditLogRepository
                .findByWorkspaceIdOrderByCreatedAtDesc(workspaceId, pageable)
                .map(AuditLogDto::from));
    }

    private String resolveActorLabel(UUID actorUserId) {
        if (actorUserId == null) {
            return "system";
        }
        return userRepository.findById(actorUserId)
                .map(AppUser::getEmail)
                .orElse("unknown");
    }

    private static String truncate(String value, int maxLength) {
        if (value == null) {
            return "";
        }
        return value.length() <= maxLength ? value : value.substring(0, maxLength);
    }
}
