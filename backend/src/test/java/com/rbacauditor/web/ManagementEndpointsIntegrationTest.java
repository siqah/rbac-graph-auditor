package com.rbacauditor.web;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalManagementPort;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Verifies that health, metrics and Prometheus endpoints are served on the separate internal
 * management port and are not exposed on the public API port.
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.datasource.url=jdbc:h2:mem:rbac_management_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1")
@ActiveProfiles("test")
class ManagementEndpointsIntegrationTest {

    @LocalServerPort
    private int serverPort;

    @LocalManagementPort
    private int managementPort;

    private final HttpClient http = HttpClient.newHttpClient();

    @Test
    void managementEndpointsAreServedOnInternalPortWithPrometheusMetrics() throws Exception {
        HttpResponse<String> health = get(managementPort, "/actuator/health");
        assertThat(health.statusCode()).isEqualTo(200);
        assertThat(health.body()).contains("\"status\":\"UP\"");

        HttpResponse<String> metrics = get(managementPort, "/actuator/metrics");
        assertThat(metrics.statusCode()).isEqualTo(200);
        assertThat(metrics.body()).contains("jvm.memory.used");

        HttpResponse<String> prometheus = get(managementPort, "/actuator/prometheus");
        assertThat(prometheus.statusCode()).isEqualTo(200);
        assertThat(prometheus.headers().firstValue("Content-Type").orElse("")).contains("text/plain");
        assertThat(prometheus.body())
                .contains("jvm_memory_used_bytes")
                .contains("application=\"rbac-graph-auditor\"");

        HttpResponse<String> unknown = get(managementPort, "/actuator/env");
        assertThat(unknown.statusCode()).isEqualTo(404);
    }

    @Test
    void actuatorEndpointsAreNotExposedOnThePublicApiPort() throws Exception {
        for (String path : new String[]{"/actuator/health", "/actuator/metrics", "/actuator/prometheus"}) {
            HttpResponse<String> response = get(serverPort, path);
            assertThat(response.statusCode())
                    .as("public API port must not serve %s", path)
                    .isIn(401, 404);
            assertThat(response.body()).doesNotContain("\"status\":\"UP\"").doesNotContain("jvm_memory_used_bytes");
        }
    }

    private HttpResponse<String> get(int port, String path) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).GET().build();
        return http.send(request, HttpResponse.BodyHandlers.ofString());
    }
}
