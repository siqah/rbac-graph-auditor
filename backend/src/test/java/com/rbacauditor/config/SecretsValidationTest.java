package com.rbacauditor.config;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SecretsValidationTest {

    private static final String STRONG_SECRET = "9f8e7d6c5b4a3210fedcba9876543210abcdef0123456789";
    private static final String ENCRYPTION_KEY = "dGVzdC1jb25uZWN0b3ItZW5jcnlwdGlvbi1rZXktMzI=";

    @Test
    void strongSecretRejectsMissingShortAndPlaceholderValues() {
        assertThatThrownBy(() -> JwtService.validateStrongSecret(null))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("JWT_SECRET must be set");
        assertThatThrownBy(() -> JwtService.validateStrongSecret("   "))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("JWT_SECRET must be set");
        assertThatThrownBy(() -> JwtService.validateStrongSecret("too-short-secret"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("at least 32 bytes");
        assertThatThrownBy(() -> JwtService.validateStrongSecret(
                "dev-only-secret-change-me-rbac-graph-auditor-2026-please-override"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("placeholder");
    }

    @Test
    void strongJwtServiceIssuesAndParsesTokens() {
        AppProperties properties = props(STRONG_SECRET, true);
        JwtService jwtService = new JwtService(properties);
        UUID userId = UUID.randomUUID();

        String token = jwtService.issueToken(userId, "prod@example.com");

        assertThat(jwtService.parseToken(token))
                .isPresent()
                .get()
                .satisfies(principal -> {
                    assertThat(principal.userId()).isEqualTo(userId);
                    assertThat(principal.email()).isEqualTo("prod@example.com");
                });
        assertThatThrownBy(() -> new JwtService(props("short", true)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("at least 32 bytes");
        assertThatThrownBy(() -> new JwtService(props("", true)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("JWT_SECRET must be set");
    }

    @Test
    void developmentModeStillAllowsTheLocalPlaceholder() {
        JwtService jwtService = new JwtService(
                props("dev-only-secret-change-me-rbac-graph-auditor-2026-please-override", false));
        String token = jwtService.issueToken(UUID.randomUUID(), "dev@example.com");
        assertThat(jwtService.parseToken(token)).isPresent();
    }

    @Test
    void productionDbPasswordValidatorRejectsMissingAndShortPasswords() {
        assertThatThrownBy(() -> new ProductionSecretsValidator(new MockEnvironment()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("DB_PASSWORD must be set");
        assertThatThrownBy(() -> new ProductionSecretsValidator(
                new MockEnvironment().withProperty("spring.datasource.password", "   ")))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("DB_PASSWORD must be set");
        assertThatThrownBy(() -> new ProductionSecretsValidator(
                new MockEnvironment().withProperty("spring.datasource.password", "rbac")))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("at least 12 characters");
        assertThatThrownBy(() -> new ProductionSecretsValidator(
                new MockEnvironment().withProperty("spring.datasource.password", "short-pass1")))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("at least 12 characters");

        ProductionSecretsValidator valid = new ProductionSecretsValidator(
                new MockEnvironment()
                        .withProperty("spring.datasource.password", "strong-db-password-123")
                        .withProperty("app.encryption.key", ENCRYPTION_KEY));
        assertThat(valid).isNotNull();
    }

    @Test
    void productionEncryptionKeyValidatorRejectsMissingMalformedAndDevDefault() {
        ProductionSecretsValidator valid = new ProductionSecretsValidator(
                new MockEnvironment()
                        .withProperty("spring.datasource.password", "strong-db-password-123")
                        .withProperty("app.encryption.key", ENCRYPTION_KEY));
        assertThat(valid).isNotNull();

        assertThatThrownBy(() -> new ProductionSecretsValidator(
                new MockEnvironment().withProperty("spring.datasource.password", "strong-db-password-123")))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("APP_ENCRYPTION_KEY must be set");
        assertThatThrownBy(() -> new ProductionSecretsValidator(
                new MockEnvironment()
                        .withProperty("spring.datasource.password", "strong-db-password-123")
                        .withProperty("app.encryption.key", "not-base64-or-32-bytes")))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("APP_ENCRYPTION_KEY must be a base64-encoded 32-byte key");
        assertThatThrownBy(() -> new ProductionSecretsValidator(
                new MockEnvironment()
                        .withProperty("spring.datasource.password", "strong-db-password-123")
                        .withProperty("app.encryption.key", EncryptionService.DEV_DEFAULT_KEY)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("development default");
    }

    private static AppProperties props(String secret, boolean requireStrongSecret) {
        return new AppProperties(
                new AppProperties.Jwt(secret, 24, 7, requireStrongSecret),
                new AppProperties.Cors(List.of()),
                new AppProperties.Cookies(false),
                new AppProperties.Demo(true),
                new AppProperties.RateLimit(false, false,
                        new AppProperties.RateLimit.Limit(1, null),
                        new AppProperties.RateLimit.Limit(1, null),
                        new AppProperties.RateLimit.Limit(1, null)),
                new AppProperties.Encryption(ENCRYPTION_KEY),
                null);
    }
}
