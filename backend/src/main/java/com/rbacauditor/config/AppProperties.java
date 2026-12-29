package com.rbacauditor.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;
import java.util.List;

@ConfigurationProperties(prefix = "app")
public record AppProperties(Jwt jwt, Cors cors, Cookies cookies, Demo demo, RateLimit rateLimit,
                            Encryption encryption, Scheduler scheduler) {

    public record Jwt(
            String secret,
            long expirationHours,
            long refreshExpirationDays,
            boolean requireStrongSecret
    ) {
    }

    public record Cors(List<String> allowedOrigins) {
    }

    public record Cookies(boolean secure) {
    }

    public record Demo(boolean enabled) {
    }

    public record Encryption(String key) {
    }

    public record RateLimit(
            boolean enabled,
            boolean trustForwardedHeaders,
            Limit login,
            Limit register,
            Limit demo
    ) {
        public record Limit(int limit, Duration window) {
        }
    }

    public record Scheduler(
            boolean enabled,
            Duration connectorSyncInterval,
            Duration connectorSyncInitialDelay
    ) {
    }
}
