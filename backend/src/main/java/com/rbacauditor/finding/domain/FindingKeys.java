package com.rbacauditor.finding.domain;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Collection;
import java.util.HexFormat;
import java.util.stream.Collectors;

/**
 * Stable semantic identity of a finding. A finding represents the same issue across two
 * snapshots when their keys match, regardless of database ids or creation timestamps. Keys
 * have a fixed length (prefix + SHA-256), so long external ids or large strongly connected
 * components cannot overflow the {@code findings.finding_key} column.
 */
public final class FindingKeys {

    public static final String ESCALATION_PREFIX = "ESCALATION_PATH:";
    public static final String CYCLE_PREFIX = "CYCLE:";
    public static final String SHADOW_ADMIN_PREFIX = "SHADOW_ADMIN:";

    private FindingKeys() {
    }

    public static String escalation(String sourceExternalId, String targetExternalId) {
        return ESCALATION_PREFIX + hash("ESCALATION_PATH\u0000" + sourceExternalId + "\u0000" + targetExternalId);
    }

    public static String cycle(Collection<String> stronglyConnectedNodes) {
        String members = stronglyConnectedNodes.stream()
                .distinct()
                .sorted()
                .collect(Collectors.joining("\u0000"));
        return CYCLE_PREFIX + hash("CYCLE\u0000" + members);
    }

    public static String shadowAdmin(String sourceExternalId) {
        return SHADOW_ADMIN_PREFIX + hash("SHADOW_ADMIN\u0000" + sourceExternalId);
    }

    private static String hash(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is required by the Java platform", e);
        }
    }
}
