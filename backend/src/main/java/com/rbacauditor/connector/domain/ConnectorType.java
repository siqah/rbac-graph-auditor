package com.rbacauditor.connector.domain;

import com.rbacauditor.snapshot.domain.Snapshot;
import com.rbacauditor.common.ApiException;

import java.util.Locale;

public enum ConnectorType {
    AWS_IAM("aws_iam", "AWS IAM"),
    GITHUB_ORG("github_org", "GitHub organization");

    private final String sourceKey;
    private final String displayName;

    ConnectorType(String sourceKey, String displayName) {
        this.sourceKey = sourceKey;
        this.displayName = displayName;
    }

    /** Snapshot source identifier stored with snapshots created by this connector type. */
    public String source() {
        return "connector_" + sourceKey;
    }

    public String displayName() {
        return displayName;
    }

    public static ConnectorType parse(String raw) {
        if (raw == null || raw.isBlank()) {
            throw ApiException.badRequest("Connector type is required. Expected AWS_IAM or GITHUB_ORG.");
        }
        try {
            return ConnectorType.valueOf(raw.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            throw ApiException.badRequest(
                    "Unknown connector type '" + raw.trim() + "'. Expected AWS_IAM or GITHUB_ORG.");
        }
    }
}
