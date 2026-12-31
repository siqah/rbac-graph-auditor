/**
 * Authentication and session management: registration, login, demo sessions,
 * access JWTs, rotating refresh tokens, and auth cookies.
 *
 * <p>Layering: {@code api} (HTTP controller and DTOs), {@code domain} (JPA
 * entities and session value types), {@code repository} (Spring Data
 * repositories), {@code service} (credentials, tokens, and cookie handling).
 */
package com.rbacauditor.auth;
