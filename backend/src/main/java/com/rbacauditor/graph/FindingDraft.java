package com.rbacauditor.graph;

/**
 * A computed finding before persistence. {@code key} is the stable semantic identity used
 * by drift diffing and simulation comparisons.
 */
public record FindingDraft(
        String key,
        FindingType findingType,
        Severity severity,
        String sourceExternalId,
        String targetExternalId,
        FindingPath path,
        String title,
        String description
) {
}
