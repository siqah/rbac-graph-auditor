package com.rbacauditor.auth.service;

import com.rbacauditor.config.AppProperties;
import com.rbacauditor.config.JwtService;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Service;

import java.time.Duration;

/**
 * Writes and clears the browser session cookies. Both cookies are HttpOnly and SameSite=Strict;
 * the Secure flag is configurable so local HTTP development remains possible, and enabled by
 * default in the production profile.
 */
@Service
public class AuthCookieService {

    public static final String ACCESS_COOKIE = "rbac_access";
    public static final String REFRESH_COOKIE = "rbac_refresh";

    private static final String ACCESS_PATH = "/";
    private static final String REFRESH_PATH = "/api/auth";

    private final boolean secure;
    private final Duration accessLifetime;
    private final Duration refreshLifetime;

    public AuthCookieService(AppProperties properties, JwtService jwtService, RefreshTokenService refreshTokenService) {
        this.secure = properties.cookies() != null && properties.cookies().secure();
        this.accessLifetime = Duration.ofSeconds(Math.max(1, jwtService.tokenLifetimeSeconds()));
        this.refreshLifetime = refreshTokenService.refreshLifetime();
    }

    public void setAuthCookies(HttpServletResponse response, String accessToken, String refreshToken) {
        response.addHeader(HttpHeaders.SET_COOKIE,
                cookie(ACCESS_COOKIE, accessToken, ACCESS_PATH, accessLifetime).toString());
        response.addHeader(HttpHeaders.SET_COOKIE,
                cookie(REFRESH_COOKIE, refreshToken, REFRESH_PATH, refreshLifetime).toString());
    }

    public void clearAuthCookies(HttpServletResponse response) {
        response.addHeader(HttpHeaders.SET_COOKIE,
                cookie(ACCESS_COOKIE, "", ACCESS_PATH, Duration.ZERO).toString());
        response.addHeader(HttpHeaders.SET_COOKIE,
                cookie(REFRESH_COOKIE, "", REFRESH_PATH, Duration.ZERO).toString());
    }

    public String readAccessToken(HttpServletRequest request) {
        return readCookie(request, ACCESS_COOKIE);
    }

    public String readRefreshToken(HttpServletRequest request) {
        return readCookie(request, REFRESH_COOKIE);
    }

    public boolean isSecure() {
        return secure;
    }

    private ResponseCookie cookie(String name, String value, String path, Duration maxAge) {
        return ResponseCookie.from(name, value)
                .httpOnly(true)
                .secure(secure)
                .sameSite("Strict")
                .path(path)
                .maxAge(maxAge)
                .build();
    }

    private static String readCookie(HttpServletRequest request, String name) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie cookie : cookies) {
            if (name.equals(cookie.getName())) {
                String value = cookie.getValue();
                return value == null || value.isBlank() ? null : value;
            }
        }
        return null;
    }
}
