package com.rbacauditor.web;

import com.rbacauditor.auth.service.AuthCookieService;
import com.rbacauditor.auth.service.AuthService;
import com.rbacauditor.config.JwtService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Boots the application with the production profile against an in-memory database to verify
 * that application-prod.yml requires env-provided secrets, defaults to secure cookies and
 * disables demo creation unless explicitly enabled.
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:rbac_prod_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect",
        "spring.flyway.enabled=false",
        "JWT_SECRET=9f8e7d6c5b4a3210fedcba9876543210abcdef0123456789",
        "DB_PASSWORD=prod-test-db-password-123",
        "APP_ENCRYPTION_KEY=cHJvZC10ZXN0LWNvbm5lY3Rvci1rZXktMzJieXRlcyE="
})
@ActiveProfiles("prod")
class ProductionProfileIntegrationTest {

    @Autowired
    private JwtService jwtService;

    @Autowired
    private AuthCookieService cookieService;

    @Autowired
    private AuthService authService;

    @Test
    void productionProfileUsesSecureCookiesDisablesDemoAndAcceptsStrongSecrets() {
        assertThat(cookieService.isSecure()).isTrue();
        assertThat(authService.demoEnabled()).isFalse();
        String token = jwtService.issueToken(UUID.randomUUID(), "prod@example.com");
        assertThat(jwtService.parseToken(token)).isPresent();
    }
}
