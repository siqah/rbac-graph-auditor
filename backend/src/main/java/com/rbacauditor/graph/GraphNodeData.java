package com.rbacauditor.graph;

import java.util.Comparator;

/**
 * A normalized node in an access graph. {@code externalId} is the stable identifier
 * used across snapshots (for example {@code user:alice} or {@code role:prod_db_admin}).
 */
public record GraphNodeData(
        String externalId,
        NodeType nodeType,
        Sensitivity sensitivity,
        String label
) {
    public static final Comparator<GraphNodeData> BY_EXTERNAL_ID =
            Comparator.comparing(GraphNodeData::externalId);

    public PathNode toPathNode() {
        return new PathNode(externalId, nodeType, sensitivity, label);
    }
}
