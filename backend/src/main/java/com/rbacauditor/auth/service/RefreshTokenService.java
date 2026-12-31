package com.rbacauditor.auth.service;

import com.rbacauditor.auth.domain.RefreshToken;
import com.rbacauditor.auth.repository.RefreshTokenRepository;
import com.rbacauditor.common.ApiException;
import com.rbacauditor.config.AppProperties;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;

/**
 * Issues and rotates opaque refresh tokens. Only a SHA-256 hash of each token is stored,
 * and rotation atomically revokes the presented token before issuing its replacement.
 */
@Service
public class RefreshTokenService {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int TOKEN_BYTES = 32;
    private static final long DEFAULT_LIFETIME_DAYS = 7;

    private final RefreshTokenRepository repository;
    private final Duration refreshLifetime;

    public RefreshTokenService(RefreshTokenRepository repository, AppProperties properties) {
        this.repository = repository;
        long days = properties.jwt() == null || properties.jwt().refreshExpirationDays() <= 0
                ? DEFAULT_LIFETIME_DAYS
                : properties.jwt().refreshExpirationDays();
        this.refreshLifetime = Duration.ofDays(days);
    }

    @Transactional
    public String issue(UUID userId) {
        String rawToken = generateToken();
        Instant now = Instant.now();
        repository.save(new RefreshToken(userId, hash(rawToken), now.plus(refreshLifetime), now));
        return rawToken;
    }

    /**
     * Validates and revokes the presented token, then issues a new token for the same user.
     * A revoked, expired, or unknown token is rejected with 401.
     */
    @Transactional
    public Rotation rotate(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            throw ApiException.unauthorized("Refresh token is missing or invalid.");
        }
        RefreshToken existing = repository.findByTokenHash(hash(rawToken))
                .orElseThrow(() -> ApiException.unauthorized("Refresh token is missing or invalid."));
        Instant now = Instant.now();
        if (existing.getRevokedAt() != null || !existing.getExpiresAt().isAfter(now)) {
            throw ApiException.unauthorized("Refresh token is missing or invalid.");
        }
        int revoked = repository.revokeIfActive(existing.getId(), now);
        if (revoked == 0) {
            throw ApiException.unauthorized("Refresh token is missing or invalid.");
        }
        String replacement = generateToken();
        repository.save(new RefreshToken(existing.getUserId(), hash(replacement), now.plus(refreshLifetime), now));
        return new Rotation(existing.getUserId(), replacement);
    }

    @Transactional
    public void revoke(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            return;
        }
        Optional<RefreshToken> existing = repository.findByTokenHash(hash(rawToken));
        existing.ifPresent(token -> repository.revokeIfActive(token.getId(), Instant.now()));
    }

    public Duration refreshLifetime() {
        return refreshLifetime;
    }

    private static String generateToken() {
        byte[] bytes = new byte[TOKEN_BYTES];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String hash(String rawToken) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(rawToken.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 is required by the Java platform", ex);
        }
    }

    public record Rotation(UUID userId, String refreshToken) {
    }
}
