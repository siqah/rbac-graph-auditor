package com.rbacauditor.graph;

/**
 * Self-contained node snapshot stored inside a finding's JSONB path payload.
 */
public record PathNode(
        String externalId,
        NodeType nodeType,
        Sensitivity sensitivity,
        String label
) {
}
