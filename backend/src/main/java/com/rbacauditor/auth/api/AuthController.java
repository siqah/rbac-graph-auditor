package com.rbacauditor.auth.api;

import com.rbacauditor.auth.api.AuthDtos.AuthConfigResponse;
import com.rbacauditor.auth.api.AuthDtos.AuthResponse;
import com.rbacauditor.auth.api.AuthDtos.LoginRequest;
import com.rbacauditor.auth.api.AuthDtos.MeResponse;
import com.rbacauditor.auth.api.AuthDtos.RegisterRequest;
import com.rbacauditor.auth.domain.AuthSession;
import com.rbacauditor.auth.service.AuthCookieService;
import com.rbacauditor.auth.service.AuthService;
import com.rbacauditor.common.ApiException;
import com.rbacauditor.config.AuthPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final AuthCookieService cookieService;

    public AuthController(AuthService authService, AuthCookieService cookieService) {
        this.authService = authService;
        this.cookieService = cookieService;
    }

    @PostMapping("/register")
    public ResponseEntity<AuthResponse> register(@Valid @RequestBody RegisterRequest request,
                                                 HttpServletResponse response) {
        return respondWithSession(HttpStatus.CREATED, authService.register(request), response);
    }

    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest request, HttpServletResponse response) {
        return respondWithSession(HttpStatus.OK, authService.login(request), response).getBody();
    }

    @PostMapping("/demo")
    public AuthResponse demo(HttpServletResponse response) {
        return respondWithSession(HttpStatus.OK, authService.demo(), response).getBody();
    }

    @PostMapping("/refresh")
    public AuthResponse refresh(HttpServletRequest request, HttpServletResponse response) {
        String refreshToken = cookieService.readRefreshToken(request);
        try {
            AuthSession session = authService.refresh(refreshToken);
            cookieService.setAuthCookies(response, session.accessToken(), session.refreshToken());
            return session.response();
        } catch (ApiException ex) {
            cookieService.clearAuthCookies(response);
            throw ex;
        }
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest request, HttpServletResponse response) {
        authService.logout(cookieService.readRefreshToken(request));
        cookieService.clearAuthCookies(response);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/config")
    public AuthConfigResponse config() {
        return new AuthConfigResponse(authService.demoEnabled());
    }

    @GetMapping("/me")
    public MeResponse me(@AuthenticationPrincipal AuthPrincipal principal) {
        return authService.me(principal.userId());
    }

    private ResponseEntity<AuthResponse> respondWithSession(HttpStatus status, AuthSession session,
                                                             HttpServletResponse response) {
        cookieService.setAuthCookies(response, session.accessToken(), session.refreshToken());
        return ResponseEntity.status(status).body(session.response());
    }
}
