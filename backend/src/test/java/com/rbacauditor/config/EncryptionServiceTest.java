package com.rbacauditor.config;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class EncryptionServiceTest {

    private static final String KEY_BASE64 = "dGVzdC1jb25uZWN0b3ItZW5jcnlwdGlvbi1rZXktMzI=";
    private static final String OTHER_KEY_BASE64 = "b3RoZXItY29ubmVjdG9yLWtleS0zMmJ5dGVzISEhISE=";

    @Test
    void roundTripProducesVersionedCiphertextWithRandomIv() {
        EncryptionService service = new EncryptionService(KEY_BASE64);
        String plaintext = "{\"region\":\"us-east-1\",\"secretAccessKey\":\"super-secret\"}";

        String first = service.encrypt(plaintext);
        String second = service.encrypt(plaintext);

        assertThat(first).startsWith("v1:");
        assertThat(first).isNotEqualTo(second);
        assertThat(first).doesNotContain("super-secret");
        assertThat(service.decrypt(first)).isEqualTo(plaintext);
        assertThat(service.decrypt(second)).isEqualTo(plaintext);
    }

    @Test
    void decryptRejectsTamperedCiphertextAndWrongKey() {
        EncryptionService service = new EncryptionService(KEY_BASE64);
        String encrypted = service.encrypt("{\"token\":\"ghp_example\"}");

        char last = encrypted.charAt(encrypted.length() - 1);
        char replacement = last == 'A' ? 'B' : 'A';
        String tampered = encrypted.substring(0, encrypted.length() - 1) + replacement;

        assertThatThrownBy(() -> service.decrypt(tampered))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("could not be decrypted");
        assertThatThrownBy(() -> service.decrypt("plain-text-secret"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("supported format");
        assertThatThrownBy(() -> new EncryptionService(OTHER_KEY_BASE64).decrypt(encrypted))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("could not be decrypted");
    }

    @Test
    void acceptsHexKeysAndRejectsMalformedKeys() {
        String hexKey = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";
        String base64OfSameKey = java.util.Base64.getEncoder()
                .encodeToString(java.util.HexFormat.of().parseHex(hexKey));

        EncryptionService fromHex = new EncryptionService(hexKey);
        String encrypted = fromHex.encrypt("value");
        assertThat(new EncryptionService(base64OfSameKey).decrypt(encrypted)).isEqualTo("value");

        assertThatThrownBy(() -> new EncryptionService(""))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("APP_ENCRYPTION_KEY");
        assertThatThrownBy(() -> new EncryptionService("dG9vLXNob3J0"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("32-byte key");
    }
}
