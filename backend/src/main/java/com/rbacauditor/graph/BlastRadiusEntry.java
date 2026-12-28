package com.rbacauditor.graph;

/**
 * Reachability score for one USER identity, computed by depth-first traversal from that identity.
 */
public record BlastRadiusEntry(
        int rank,
        String externalId,
        String label,
        int reachableResources,
        int criticalResources,
        int highResources,
        int mediumResources,
        int lowResources,
        int reachableRoles,
        int reachableNodes
) {
}
