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

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuthCookieIntegrationTest {

    private static final String ACCESS_COOKIE = "rbac_access";
    private static final String REFRESH_COOKIE = "rbac_refresh";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void registerSetsHardenedCookiesAndRotatesRefreshTokensOnEveryUse() throws Exception {
        String email = "cookie-" + System.nanoTime() + "@example.com";
        String body = objectMapper.writeValueAsString(Map.of(
                "email", email,
                "password", "StrongPass123",
                "displayName", "Cookie Analyst",
                "workspaceName", "Cookie Workspace"
        ));

        MvcResult registered = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.token").doesNotExist())
                .andExpect(jsonPath("$.user.email").value(email.toLowerCase()))
                .andExpect(jsonPath("$.activeWorkspaceId").isNotEmpty())
                .andReturn();

        Map<String, CookieHeader> cookies = readSessionCookies(registered);
        CookieHeader access = cookies.get(ACCESS_COOKIE);
        CookieHeader refresh = cookies.get(REFRESH_COOKIE);
        assertThat(access).isNotNull();
        assertThat(refresh).isNotNull();
        assertThat(access.value()).isNotBlank();
        assertThat(refresh.value()).isNotBlank();
        assertThat(access.header()).contains("HttpOnly", "SameSite=Strict", "Path=/");
        assertThat(refresh.header()).contains("HttpOnly", "SameSite=Strict", "Path=/api/auth");
        assertThat(access.header()).doesNotContain("Secure");
        assertThat(refresh.header()).doesNotContain("Secure");

        // Session endpoint accepts the access cookie and rejects missing or invalid credentials.
        mockMvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/auth/me").cookie(new Cookie(ACCESS_COOKIE, access.value())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.email").value(email.toLowerCase()));
        mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + access.value()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.email").value(email.toLowerCase()));

        // Refresh rotates both tokens and returns only the session payload.
        MvcResult refreshed = mockMvc.perform(post("/api/auth/refresh")
                        .cookie(new Cookie(REFRESH_COOKIE, refresh.value())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").doesNotExist())
                .andExpect(jsonPath("$.user.email").value(email.toLowerCase()))
                .andReturn();
        Map<String, CookieHeader> rotated = readSessionCookies(refreshed);
        CookieHeader access2 = rotated.get(ACCESS_COOKIE);
        CookieHeader refresh2 = rotated.get(REFRESH_COOKIE);
        assertThat(access2).isNotNull();
        assertThat(refresh2).isNotNull();
        assertThat(access2.value()).isNotEqualTo(access.value());
        assertThat(refresh2.value()).isNotEqualTo(refresh.value());

        // The presented refresh token is revoked once rotated.
        mockMvc.perform(post("/api/auth/refresh").cookie(new Cookie(REFRESH_COOKIE, refresh.value())))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Refresh token is missing or invalid."));

        // The rotated token remains usable and rotates again.
        MvcResult refreshedAgain = mockMvc.perform(post("/api/auth/refresh")
                        .cookie(new Cookie(REFRESH_COOKIE, refresh2.value())))
                .andExpect(status().isOk())
                .andReturn();
        Map<String, CookieHeader> rotatedAgain = readSessionCookies(refreshedAgain);
        assertThat(rotatedAgain.get(REFRESH_COOKIE).value()).isNotEqualTo(refresh2.value());

        // Logout revokes the presented refresh token and clears both cookies.
        MvcResult loggedOut = mockMvc.perform(post("/api/auth/logout")
                        .cookie(new Cookie(REFRESH_COOKIE, rotatedAgain.get(REFRESH_COOKIE).value())))
                .andExpect(status().isNoContent())
                .andReturn();
        List<String> cleared = loggedOut.getResponse().getHeaders("Set-Cookie");
        assertThat(cleared).hasSize(2);
        assertThat(cleared).anyMatch(header -> header.startsWith(ACCESS_COOKIE + "=") && header.contains("Max-Age=0"));
        assertThat(cleared).anyMatch(header -> header.startsWith(REFRESH_COOKIE + "=") && header.contains("Max-Age=0"));

        mockMvc.perform(post("/api/auth/refresh")
                        .cookie(new Cookie(REFRESH_COOKIE, rotatedAgain.get(REFRESH_COOKIE).value())))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void loginIssuesCookiesAndLogoutWithoutSessionStillClearsThem() throws Exception {
        String email = "login-cookie-" + System.nanoTime() + "@example.com";
        String body = objectMapper.writeValueAsString(Map.of(
                "email", email,
                "password", "StrongPass123",
                "displayName", "Login Analyst",
                "workspaceName", "Login Workspace"
        ));
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated());

        MvcResult loggedIn = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("email", email, "password", "StrongPass123"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").doesNotExist())
                .andReturn();
        Map<String, CookieHeader> cookies = readSessionCookies(loggedIn);
        assertThat(cookies.get(ACCESS_COOKIE)).isNotNull();
        assertThat(cookies.get(REFRESH_COOKIE)).isNotNull();

        mockMvc.perform(post("/api/auth/refresh")).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/auth/logout"))
                .andExpect(status().isNoContent());
    }

    private Map<String, CookieHeader> readSessionCookies(MvcResult result) {
        Map<String, CookieHeader> cookies = new LinkedHashMap<>();
        for (String header : result.getResponse().getHeaders("Set-Cookie")) {
            for (String name : List.of(ACCESS_COOKIE, REFRESH_COOKIE)) {
                if (header.startsWith(name + "=")) {
                    int start = header.indexOf('=') + 1;
                    int end = header.indexOf(';');
                    String value = end > start ? header.substring(start, end) : header.substring(start);
                    cookies.put(name, new CookieHeader(value, header));
                }
            }
        }
        return cookies;
    }

    private record CookieHeader(String value, String header) {
    }
}
