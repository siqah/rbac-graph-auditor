package com.rbacauditor.web;

import com.rbacauditor.workspace.domain.Workspace;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "app.demo.enabled=false",
        "app.rate-limit.enabled=true",
        "app.rate-limit.trust-forwarded-headers=true",
        "app.rate-limit.login.limit=2",
        "app.rate-limit.login.window=1m",
        "app.rate-limit.register.limit=2",
        "app.rate-limit.register.window=1m",
        "app.rate-limit.demo.limit=1",
        "app.rate-limit.demo.window=1m"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class RateLimitAndDemoGateIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void loginRateLimitReturns429WithRetryAfterPerClientIp() throws Exception {
        String body = """
                {"email":"nobody-%d@example.com","password":"WrongPassword1"}
                """;
        for (int attempt = 0; attempt < 2; attempt++) {
            mockMvc.perform(post("/api/auth/login")
                            .header("X-Forwarded-For", "203.0.113.10")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body.formatted(attempt)))
                    .andExpect(status().isUnauthorized());
        }

        MvcResult limited = mockMvc.perform(post("/api/auth/login")
                        .header("X-Forwarded-For", "203.0.113.10, 10.0.0.1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body.formatted(2)))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(jsonPath("$.status").value(429))
                .andExpect(jsonPath("$.error").value("Too Many Requests"))
                .andReturn();
        long retryAfter = Long.parseLong(limited.getResponse().getHeader("Retry-After"));
        assertThat(retryAfter).isBetween(1L, 60L);

        // A different client IP has its own window.
        mockMvc.perform(post("/api/auth/login")
                        .header("X-Forwarded-For", "203.0.113.11")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body.formatted(3)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void registerAndDemoEndpointsAreRateLimitedAndDemoCreationIsDisabled() throws Exception {
        mockMvc.perform(get("/api/auth/config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.demoEnabled").value(false));

        // Registration is limited to two requests per window per IP.
        MvcResult first = mockMvc.perform(post("/api/auth/register")
                        .header("X-Forwarded-For", "203.0.113.20")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(registerBody("ratelimit-one-" + System.nanoTime() + "@example.com")))
                .andExpect(status().isCreated())
                .andReturn();
        mockMvc.perform(post("/api/auth/register")
                        .header("X-Forwarded-For", "203.0.113.20")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(registerBody("ratelimit-two-" + System.nanoTime() + "@example.com")))
                .andExpect(status().isCreated());
        mockMvc.perform(post("/api/auth/register")
                        .header("X-Forwarded-For", "203.0.113.20")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(registerBody("ratelimit-three-" + System.nanoTime() + "@example.com")))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"));

        // Demo workspace creation is disabled even on the first request.
        mockMvc.perform(post("/api/auth/demo")
                        .header("X-Forwarded-For", "203.0.113.40"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("Demo mode is disabled."));
        // The next attempt in the same demo bucket is rate limited.
        mockMvc.perform(post("/api/auth/demo")
                        .header("X-Forwarded-For", "203.0.113.40"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"));

        // Seeding the demo dataset into an existing workspace is gated too.
        String accessToken = accessCookie(first);
        String workspaceId = objectMapper.readTree(first.getResponse().getContentAsString())
                .get("activeWorkspaceId").asText();
        mockMvc.perform(post("/api/workspaces/{workspaceId}/snapshots/demo", workspaceId)
                        .header("X-Forwarded-For", "203.0.113.41")
                        .cookie(new Cookie("rbac_access", accessToken)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("Demo mode is disabled."));
    }

    private String registerBody(String email) throws Exception {
        return objectMapper.writeValueAsString(Map.of(
                "email", email,
                "password", "StrongPass123",
                "displayName", "Rate Limit User",
                "workspaceName", "Rate Limit Workspace"
        ));
    }

    private String accessCookie(MvcResult result) {
        for (String header : result.getResponse().getHeaders("Set-Cookie")) {
            if (header.startsWith("rbac_access=")) {
                int start = header.indexOf('=') + 1;
                int end = header.indexOf(';');
                return end > start ? header.substring(start, end) : header.substring(start);
            }
        }
        throw new AssertionError("No access cookie on response");
    }
}
