package com.rbacauditor.auth.domain;

import com.rbacauditor.auth.api.AuthDtos.AuthResponse;

/**
 * Internal result of an authentication flow. Tokens are delivered only through HttpOnly
 * cookies by the controller and are never serialized into the response body.
 */
public record AuthSession(String accessToken, String refreshToken, AuthResponse response) {
}
