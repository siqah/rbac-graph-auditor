package com.rbacauditor.config;

import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/**
 * Validates production-only secrets as early as possible so a misconfigured deployment
 * fails at startup instead of running with an empty or trivially weak database password
 * or connector encryption key. The JWT secret is validated by {@link JwtService} when
 * strong-secret mode is enabled.
 */
@Component
@Profile("prod")
public class ProductionSecretsValidator {

    static final int MIN_DB_PASSWORD_LENGTH = 12;

    public ProductionSecretsValidator(Environment environment) {
        validateDbPassword(environment.getProperty("spring.datasource.password"));
        EncryptionService.validateProductionKey(environment.getProperty("app.encryption.key"));
    }

    static void validateDbPassword(String password) {
        if (password == null || password.isBlank()) {
            throw new IllegalStateException(
                    "DB_PASSWORD must be set in the production profile (minimum "
                            + MIN_DB_PASSWORD_LENGTH + " characters).");
        }
        if (password.length() < MIN_DB_PASSWORD_LENGTH) {
            throw new IllegalStateException(
                    "DB_PASSWORD must be at least " + MIN_DB_PASSWORD_LENGTH
                            + " characters in the production profile.");
        }
    }
}
