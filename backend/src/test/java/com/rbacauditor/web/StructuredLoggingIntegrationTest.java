package com.rbacauditor.web;

import com.rbacauditor.workspace.domain.Workspace;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.rbacauditor.common.MdcContext;
import com.rbacauditor.config.RequestIdFilter;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Verifies that console logs are single-line JSON with requestId and workspaceId exposed as
 * top-level fields, incoming request IDs are echoed or sanitized, and MDC context never leaks
 * between requests on the same thread.
 */
@SpringBootTest(properties =
        "spring.datasource.url=jdbc:h2:mem:rbac_observability_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1")
@AutoConfigureMockMvc
@ActiveProfiles("test")
@ExtendWith(OutputCaptureExtension.class)
class StructuredLoggingIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void structuredLogsIncludeRequestAndWorkspaceIdsAndClearMdcBetweenRequests(CapturedOutput output) throws Exception {
        String email = "Observability-" + System.nanoTime() + "@Example.com";
        String registerBody = objectMapper.writeValueAsString(Map.of(
                "email", email,
                "password", "StrongPass123",
                "displayName", "Observability Tester",
                "workspaceName", "Observability Workspace"));

        MvcResult registered = mockMvc.perform(post("/api/auth/register")
                        .header(RequestIdFilter.REQUEST_ID_HEADER, "trace-register-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(registerBody))
                .andExpect(status().isCreated())
                .andReturn();
        assertThat(registered.getResponse().getHeader(RequestIdFilter.REQUEST_ID_HEADER))
                .isEqualTo("trace-register-1");
        String workspaceId = objectMapper.readTree(registered.getResponse().getContentAsString())
                .get("activeWorkspaceId").asText();
        String token = null;
        for (String header : registered.getResponse().getHeaders("Set-Cookie")) {
            if (header.startsWith("rbac_access=")) {
                token = header.substring("rbac_access=".length(), header.indexOf(';'));
            }
        }
        assertThat(token).isNotBlank();
        assertThat(MDC.get(MdcContext.REQUEST_ID)).isNull();
        assertThat(MDC.get(MdcContext.WORKSPACE_ID)).isNull();

        MvcResult auditResponse = mockMvc.perform(get("/api/workspaces/{workspaceId}/audit-logs", workspaceId)
                        .header(RequestIdFilter.REQUEST_ID_HEADER, "trace-audit-2")
                        .cookie(new Cookie("rbac_access", token)))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(auditResponse.getResponse().getHeader(RequestIdFilter.REQUEST_ID_HEADER))
                .isEqualTo("trace-audit-2");
        assertThat(MDC.get(MdcContext.REQUEST_ID)).isNull();
        assertThat(MDC.get(MdcContext.WORKSPACE_ID)).isNull();

        // A subsequent request without workspace authorization must not inherit workspaceId.
        MvcResult configResponse = mockMvc.perform(get("/api/auth/config")
                        .header(RequestIdFilter.REQUEST_ID_HEADER, "trace-config-3"))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(configResponse.getResponse().getHeader(RequestIdFilter.REQUEST_ID_HEADER))
                .isEqualTo("trace-config-3");

        // Unsafe incoming values are replaced with a generated UUID and echoed back.
        MvcResult sanitized = mockMvc.perform(get("/api/auth/config")
                        .header(RequestIdFilter.REQUEST_ID_HEADER, "bad id with spaces"))
                .andExpect(status().isOk())
                .andReturn();
        String generatedId = sanitized.getResponse().getHeader(RequestIdFilter.REQUEST_ID_HEADER);
        assertThat(generatedId).isNotEqualTo("bad id with spaces");
        assertThat(UUID.fromString(generatedId)).isNotNull();

        JsonNode registerLog = findHttpLog(output, "POST /api/auth/register -> 201", "trace-register-1");
        assertThat(registerLog.at("/log/level").asText()).isEqualTo("INFO");
        assertThat(registerLog.at("/service/name").asText()).isEqualTo("rbac-graph-auditor");

        JsonNode auditLog = findHttpLog(output, "GET /api/workspaces/" + workspaceId + "/audit-logs -> 200",
                "trace-audit-2");
        assertThat(auditLog.get("requestId").asText()).isEqualTo("trace-audit-2");
        assertThat(auditLog.get("workspaceId").asText()).isEqualTo(workspaceId);

        JsonNode configLog = findHttpLog(output, "GET /api/auth/config -> 200", "trace-config-3");
        assertThat(configLog.get("requestId").asText()).isEqualTo("trace-config-3");
        assertThat(configLog.has("workspaceId")).isFalse();
    }

    private JsonNode findHttpLog(CapturedOutput output, String messageFragment, String requestId) throws Exception {
        for (String line : output.getOut().split("\\R")) {
            if (!line.startsWith("{")) {
                continue;
            }
            JsonNode node = objectMapper.readTree(line);
            String message = node.path("message").asText("");
            if (message.contains(messageFragment) && requestId.equals(node.path("requestId").asText())) {
                return node;
            }
        }
        throw new AssertionError("No structured log line containing '" + messageFragment
                + "' with requestId '" + requestId + "'");
    }
}
