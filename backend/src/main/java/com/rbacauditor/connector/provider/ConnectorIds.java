package com.rbacauditor.connector.provider;

import com.rbacauditor.ingest.PolicyGraphAssembler;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;

/** Shared normalization helpers for connector-generated node ids, labels, and hashes. */
final class ConnectorIds {

    private ConnectorIds() {
    }

    static String externalId(String raw) {
        String cleaned = raw == null ? "" : raw.trim();
        StringBuilder safe = new StringBuilder(cleaned.length());
        for (int i = 0; i < cleaned.length(); i++) {
            char ch = cleaned.charAt(i);
            safe.append(Character.isWhitespace(ch) || Character.isISOControl(ch) ? '_' : ch);
        }
        String value = safe.toString();
        if (value.isEmpty()) {
            value = "unknown";
        }
        int max = PolicyGraphAssembler.MAX_EXTERNAL_ID_LENGTH;
        if (value.length() <= max) {
            return value;
        }
        String hash = sha256Hex(value).substring(0, 10);
        return value.substring(0, max - hash.length() - 1) + ":" + hash;
    }

    static String label(String raw, String fallback) {
        String value = raw == null ? "" : raw.trim().replaceAll("\\s+", " ");
        if (value.isEmpty()) {
            value = fallback == null ? "" : fallback;
        }
        int max = PolicyGraphAssembler.MAX_LABEL_LENGTH;
        if (value.length() <= max) {
            return value;
        }
        return value.substring(0, max - 3) + "...";
    }

    static String shortHash(String raw) {
        return sha256Hex(raw).substring(0, 8);
    }

    private static String sha256Hex(String raw) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(raw.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest).toLowerCase(Locale.ROOT);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 is required by the Java platform", ex);
        }
    }
}
