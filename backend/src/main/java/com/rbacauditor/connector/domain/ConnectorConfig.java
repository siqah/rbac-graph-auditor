package com.rbacauditor.connector.domain;

import com.rbacauditor.connector.provider.SnapshotConnector;
import com.rbacauditor.common.ApiException;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/**
 * Decrypted connector configuration handed to a {@link SnapshotConnector}. Settings are
 * string key/value pairs; validation messages are user-facing and never echo secret values.
 */
public record ConnectorConfig(ConnectorType type, Map<String, Object> settings) {

    public ConnectorConfig {
        if (type == null) {
            throw ApiException.badRequest("Connector type is required.");
        }
        Map<String, Object> normalized = new LinkedHashMap<>();
        if (settings != null) {
            for (Map.Entry<String, Object> entry : settings.entrySet()) {
                String key = entry.getKey();
                if (key == null || key.isBlank()) {
                    throw ApiException.badRequest("Connector configuration contains an empty setting name.");
                }
                Object value = entry.getValue();
                if (value == null) {
                    continue;
                }
                if (!(value instanceof String text)) {
                    throw ApiException.badRequest("Setting '" + key + "' must be a string.");
                }
                normalized.put(key, text);
            }
        }
        settings = Collections.unmodifiableMap(normalized);
    }

    public static ConnectorConfig of(ConnectorType type, Map<String, Object> settings) {
        return new ConnectorConfig(type, settings);
    }

    public String optionalText(String key) {
        Object raw = settings.get(key);
        if (raw == null) {
            return null;
        }
        String text = ((String) raw).trim();
        return text.isEmpty() ? null : text;
    }

    public String requireText(String key, String message) {
        String value = optionalText(key);
        if (value == null) {
            throw ApiException.badRequest(message);
        }
        return value;
    }

    public void allowOnly(String... keys) {
        Set<String> allowed = Set.of(keys);
        for (String key : settings.keySet()) {
            if (!allowed.contains(key)) {
                throw ApiException.badRequest("Unknown setting '" + key + "'.");
            }
        }
    }
}
