package com.rbacauditor.ingest;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.encryption.AccessPermission;
import org.apache.pdfbox.pdmodel.encryption.StandardProtectionPolicy;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;

import java.io.ByteArrayOutputStream;
import java.io.IOException;

/** Generates small PDF fixtures for ingest tests without binary resources. */
public final class PdfTestDocuments {

    private PdfTestDocuments() {
    }

    public static byte[] fromLines(String... lines) throws IOException {
        return build(false, false, lines);
    }

    public static byte[] blank() throws IOException {
        return build(false, true);
    }

    public static byte[] encrypted(String... lines) throws IOException {
        return build(true, false, lines);
    }

    private static byte[] build(boolean encrypted, boolean blank, String... lines) throws IOException {
        try (PDDocument document = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage(PDRectangle.LETTER);
            document.addPage(page);
            if (!blank) {
                try (PDPageContentStream stream = new PDPageContentStream(document, page)) {
                    stream.beginText();
                    stream.setFont(new PDType1Font(Standard14Fonts.FontName.COURIER), 8);
                    stream.setLeading(10f);
                    stream.newLineAtOffset(36, 756);
                    for (String line : lines) {
                        stream.showText(line);
                        stream.newLine();
                    }
                    stream.endText();
                }
            }
            if (encrypted) {
                AccessPermission permission = new AccessPermission();
                StandardProtectionPolicy policy = new StandardProtectionPolicy("owner-secret", "user-secret", permission);
                policy.setEncryptionKeyLength(128);
                document.protect(policy);
            }
            document.save(out);
            return out.toByteArray();
        }
    }
}
