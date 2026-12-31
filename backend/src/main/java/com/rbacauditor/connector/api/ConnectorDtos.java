package com.rbacauditor.connector.api;

import com.rbacauditor.connector.domain.Connector;
import com.rbacauditor.connector.domain.ConnectorType;
import com.rbacauditor.drift.api.DriftDtos.DriftSummary;
import com.rbacauditor.graph.AnalysisSummary;
import com.rbacauditor.snapshot.api.SnapshotDtos.SnapshotDto;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class ConnectorDtos {

    private ConnectorDtos() {
    }

    public record CreateConnectorRequest(
            @NotNull UUID workspaceId,
            @NotBlank @Size(max = 60) String name,
            @NotBlank String type,
            @NotNull Map<String, Object> config
    ) {
    }

    public record ConnectorDto(
            UUID id,
            UUID workspaceId,
            String name,
            ConnectorType type,
            Map<String, Object> summary,
            Instant createdAt,
            Instant lastSyncedAt,
            UUID lastSnapshotId
    ) {
        public static ConnectorDto from(Connector connector, Map<String, Object> summary) {
            return new ConnectorDto(
                    connector.getId(),
                    connector.getWorkspaceId(),
                    connector.getName(),
                    connector.getType(),
                    summary == null ? Map.of() : summary,
                    connector.getCreatedAt(),
                    connector.getLastSyncedAt(),
                    connector.getLastSnapshotId()
            );
        }
    }

    public record ConnectorSyncResponse(
            ConnectorDto connector,
            SnapshotDto snapshot,
            List<String> warnings,
            AnalysisSummary summary,
            DriftSummary drift
    ) {
    }
}
