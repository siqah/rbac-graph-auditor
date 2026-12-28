package com.rbacauditor.config;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

@Service
public class JwtService {

    private static final int MIN_STRONG_SECRET_BYTES = 32;

    private final SecretKey signingKey;
    private final Duration tokenLifetime;

    public JwtService(AppProperties properties) {
        String secret = properties.jwt() == null ? null : properties.jwt().secret();
        boolean requireStrongSecret = properties.jwt() != null && properties.jwt().requireStrongSecret();
        if (requireStrongSecret) {
            validateStrongSecret(secret);
        } else if (secret == null || secret.isBlank()) {
            throw new IllegalStateException("app.jwt.secret must be configured");
        }
        this.signingKey = Keys.hmacShaKeyFor(
                deriveKeyBytes(requireStrongSecret ? secret.trim() : secret, requireStrongSecret));
        long hours = properties.jwt() != null && properties.jwt().expirationHours() > 0
                ? properties.jwt().expirationHours()
                : 24;
        this.tokenLifetime = Duration.ofHours(hours);
    }

    public String issueToken(UUID userId, String email) {
        Instant now = Instant.now();
        return Jwts.builder()
                .id(UUID.randomUUID().toString())
                .subject(userId.toString())
                .claim("email", email)
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plus(tokenLifetime)))
                .signWith(signingKey)
                .compact();
    }

    public Optional<AuthPrincipal> parseToken(String token) {
        try {
            Claims claims = Jwts.parser()
                    .verifyWith(signingKey)
                    .build()
                    .parseSignedClaims(token)
                    .getPayload();
            UUID userId = UUID.fromString(claims.getSubject());
            return Optional.of(new AuthPrincipal(userId, claims.get("email", String.class)));
        } catch (JwtException | IllegalArgumentException ex) {
            return Optional.empty();
        }
    }

    public long tokenLifetimeSeconds() {
        return tokenLifetime.toSeconds();
    }

    static void validateStrongSecret(String secret) {
        String trimmed = secret == null ? "" : secret.trim();
        if (trimmed.isEmpty()) {
            throw new IllegalStateException(
                    "JWT_SECRET must be set when app.jwt.require-strong-secret is enabled.");
        }
        if (trimmed.getBytes(StandardCharsets.UTF_8).length < MIN_STRONG_SECRET_BYTES) {
            throw new IllegalStateException(
                    "JWT_SECRET must be at least " + MIN_STRONG_SECRET_BYTES
                            + " bytes when app.jwt.require-strong-secret is enabled.");
        }
        String lower = trimmed.toLowerCase(Locale.ROOT);
        if (lower.contains("change-me") || lower.contains("changeme") || lower.contains("dev-only")
                || lower.contains("please-override") || lower.contains("replace-me")
                || lower.contains("placeholder")) {
            throw new IllegalStateException(
                    "JWT_SECRET must be a random production secret, not a placeholder or weak default.");
        }
    }

    private static byte[] deriveKeyBytes(String secret, boolean requireStrongSecret) {
        byte[] raw = secret.getBytes(StandardCharsets.UTF_8);
        if (raw.length >= 32) {
            return raw;
        }
        if (requireStrongSecret) {
            throw new IllegalStateException("JWT_SECRET must be at least 32 bytes in production.");
        }
        try {
            // Short development secrets are expanded with SHA-256 to meet the 256-bit HS256 minimum.
            return MessageDigest.getInstance("SHA-256").digest(raw);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is required by the Java platform", e);
        }
    }
}
