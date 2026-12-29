package com.rbacauditor.config;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;

/**
 * AES-256-GCM encryption for connector credentials stored at rest.
 *
 * <p>Each ciphertext uses a fresh random 96-bit IV and binds the payload to a fixed
 * application context string through GCM additional authenticated data. The stored format is
 * {@code v1:<base64(iv || ciphertext || 128-bit tag)>}. The key must be supplied as a
 * base64-encoded 32-byte value (or 64-character hex) through {@code APP_ENCRYPTION_KEY}.</p>
 */
@Service
public class EncryptionService {

    /** Base64 encoding of the 32-byte ASCII development key {@code dev-only-connector-key-32bytes!!}. */
    public static final String DEV_DEFAULT_KEY = "ZGV2LW9ubHktY29ubmVjdG9yLWtleS0zMmJ5dGVzISE=";

    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final String PREFIX = "v1:";
    private static final int KEY_BYTES = 32;
    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;
    private static final byte[] AAD =
            "rbac-graph-auditor/connector-config/v1".getBytes(StandardCharsets.UTF_8);
    private static final String KEY_FORMAT_MESSAGE =
            "APP_ENCRYPTION_KEY must be a base64-encoded 32-byte key (or 64-character hex).";

    private final SecretKeySpec key;
    private final SecureRandom secureRandom = new SecureRandom();

    @Autowired
    public EncryptionService(AppProperties properties) {
        this(properties.encryption() == null ? null : properties.encryption().key());
    }

    EncryptionService(String rawKey) {
        this.key = new SecretKeySpec(parseKey(rawKey, KEY_FORMAT_MESSAGE), "AES");
    }

    public String encrypt(String plaintext) {
        if (plaintext == null) {
            throw new IllegalArgumentException("Plaintext must not be null.");
        }
        try {
            byte[] iv = new byte[IV_BYTES];
            secureRandom.nextBytes(iv);
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
            cipher.updateAAD(AAD);
            byte[] ciphertext = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            byte[] combined = ByteBuffer.allocate(iv.length + ciphertext.length)
                    .put(iv)
                    .put(ciphertext)
                    .array();
            return PREFIX + Base64.getEncoder().encodeToString(combined);
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("Could not encrypt connector configuration.", ex);
        }
    }

    public String decrypt(String encoded) {
        if (encoded == null || !encoded.startsWith(PREFIX)) {
            throw new IllegalStateException("Stored connector configuration is not in a supported format.");
        }
        try {
            byte[] combined = Base64.getDecoder().decode(encoded.substring(PREFIX.length()));
            if (combined.length <= IV_BYTES) {
                throw new IllegalStateException("Stored connector configuration is truncated.");
            }
            byte[] iv = new byte[IV_BYTES];
            System.arraycopy(combined, 0, iv, 0, IV_BYTES);
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
            cipher.updateAAD(AAD);
            byte[] plaintext = cipher.doFinal(combined, IV_BYTES, combined.length - IV_BYTES);
            return new String(plaintext, StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | IllegalArgumentException ex) {
            throw new IllegalStateException("Stored connector configuration could not be decrypted.", ex);
        }
    }

    /**
     * Validates the production key with messages that name the {@code APP_ENCRYPTION_KEY}
     * variable. Rejects missing values, malformed keys, and the development default.
     */
    static void validateProductionKey(String rawKey) {
        if (rawKey == null || rawKey.isBlank()) {
            throw new IllegalStateException(
                    "APP_ENCRYPTION_KEY must be set to a base64-encoded 32-byte key in the production profile.");
        }
        byte[] parsed;
        try {
            parsed = parseKey(rawKey, KEY_FORMAT_MESSAGE);
        } catch (IllegalArgumentException ex) {
            throw new IllegalStateException(
                    "APP_ENCRYPTION_KEY must be a base64-encoded 32-byte key (or 64-character hex) "
                            + "in the production profile.");
        }
        if (Arrays.equals(parsed, parseKey(DEV_DEFAULT_KEY, KEY_FORMAT_MESSAGE))) {
            throw new IllegalStateException(
                    "APP_ENCRYPTION_KEY must not use the development default in the production profile.");
        }
    }

    static byte[] parseKey(String raw, String message) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException("app.encryption.key must be configured. " + message);
        }
        String trimmed = raw.trim();
        byte[] decoded = decodeBase64(trimmed);
        if (decoded != null && decoded.length == KEY_BYTES) {
            return decoded;
        }
        // A 64-character hex key is also syntactically valid base64 (decoding to 48 bytes),
        // so only fall through to hex when the base64 interpretation is the wrong size.
        if (trimmed.length() == KEY_BYTES * 2 && trimmed.toLowerCase(Locale.ROOT).matches("[0-9a-f]+")) {
            return HexFormat.of().parseHex(trimmed);
        }
        throw new IllegalArgumentException(message);
    }

    private static byte[] decodeBase64(String value) {
        try {
            return Base64.getDecoder().decode(value);
        } catch (IllegalArgumentException ignored) {
            try {
                return Base64.getUrlDecoder().decode(value);
            } catch (IllegalArgumentException ex) {
                return null;
            }
        }
    }
}
