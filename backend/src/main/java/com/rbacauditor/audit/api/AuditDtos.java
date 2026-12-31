package com.rbacauditor.audit.api;

import com.rbacauditor.audit.domain.AuditLog;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

public final class AuditDtos {

    private AuditDtos() {
    }

    public record AuditLogDto(
            UUID id,
            UUID workspaceId,
            UUID actorUserId,
            String actorLabel,
            String action,
            String entityType,
            UUID entityId,
            String summary,
            Map<String, Object> metadata,
            Instant createdAt
    ) {
        public static AuditLogDto from(AuditLog entry) {
            return new AuditLogDto(
                    entry.getId(),
                    entry.getWorkspaceId(),
                    entry.getActorUserId(),
                    entry.getActorLabel(),
                    entry.getAction(),
                    entry.getEntityType(),
                    entry.getEntityId(),
                    entry.getSummary(),
                    entry.getMetadata() == null ? Map.of() : entry.getMetadata(),
                    entry.getCreatedAt()
            );
        }
    }
}
