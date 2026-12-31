package com.rbacauditor.connector.provider;

import com.rbacauditor.connector.domain.ConnectorConfig;
import com.rbacauditor.connector.domain.ConnectorType;
import com.rbacauditor.connector.domain.GraphPayload;
import java.util.Map;

/**
 * Pluggable source adapter that translates a provider's access-control state into a graph
 * payload which the standard ingest/analyzer pipeline can persist as a snapshot.
 */
public interface SnapshotConnector {

    ConnectorType type();

    /**
     * Validates required settings and types without making network calls. Failures are
     * reported as {@code ApiException} with status 400.
     */
    void validate(ConnectorConfig config);

    GraphPayload fetchSnapshot(ConnectorConfig config);

    /**
     * Non-secret fields that may be shown in API responses and the UI (for example the AWS
     * region or GitHub organization). Must never include credentials.
     */
    Map<String, Object> publicSummary(ConnectorConfig config);
}
