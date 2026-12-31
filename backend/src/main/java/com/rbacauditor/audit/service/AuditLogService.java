package com.rbacauditor.audit.service;

import com.rbacauditor.audit.domain.AuditLog;
import com.rbacauditor.audit.repository.AuditLogRepository;
import com.rbacauditor.audit.api.AuditDtos.AuditLogDto;
import com.rbacauditor.auth.domain.AppUser;
import com.rbacauditor.auth.repository.AppUserRepository;
import com.rbacauditor.common.ApiException;
import com.rbacauditor.workspace.service.WorkspaceAccessService;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class AuditLogService {

    private static final int MIN_LIMIT = 1;
    private static final int MAX_LIMIT = 200;
    private static final int DEFAULT_LIMIT = 50;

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
    public List<AuditLogDto> list(UUID workspaceId, UUID userId, Integer limit) {
        workspaceAccessService.requireWorkspace(workspaceId, userId);
        int resolvedLimit = limit == null ? DEFAULT_LIMIT : limit;
        if (resolvedLimit < MIN_LIMIT || resolvedLimit > MAX_LIMIT) {
            throw ApiException.badRequest(
                    "limit must be between " + MIN_LIMIT + " and " + MAX_LIMIT + ".");
        }
        return auditLogRepository
                .findByWorkspaceIdOrderByCreatedAtDesc(workspaceId, PageRequest.of(0, resolvedLimit))
                .stream()
                .map(AuditLogDto::from)
                .toList();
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
