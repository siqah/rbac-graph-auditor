package com.rbacauditor.ingest;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.stereotype.Component;

import java.io.IOException;

/**
 * Parses text-based PDF policy exports. PDFBox extracts the text layer, then the content is
 * treated as a JSON graph export when it contains a JSON object, otherwise as edge-centric CSV.
 *
 * <p>PDF text extraction often inserts line breaks and spaces between tokens, including inside
 * wrapped string values. For JSON, whitespace outside strings is removed and whitespace runs
 * inside strings are collapsed to single spaces before handing off to {@link JsonPolicyParser}.</p>
 */
@Component
public class PdfPolicyParser {

    /** Guard against PDFs that expand to an unreasonable amount of text. */
    private static final int MAX_EXTRACTED_CHARS = 10_000_000;

    private final JsonPolicyParser jsonPolicyParser;
    private final CsvPolicyParser csvPolicyParser;

    public PdfPolicyParser(JsonPolicyParser jsonPolicyParser, CsvPolicyParser csvPolicyParser) {
        this.jsonPolicyParser = jsonPolicyParser;
        this.csvPolicyParser = csvPolicyParser;
    }

    public ParsedPolicy parse(byte[] content) {
        String text = extractText(content);
        if (text.isBlank()) {
            throw new IngestException("PDF contains no extractable text. Scanned or image-only PDFs are not supported.");
        }
        if (text.length() > MAX_EXTRACTED_CHARS) {
            throw new IngestException("Extracted PDF text is too large. Upload a PDF containing at most 5 MB of policy data.");
        }

        int objectStart = text.indexOf('{');
        if (objectStart >= 0) {
            int objectEnd = text.lastIndexOf('}');
            if (objectEnd <= objectStart) {
                throw new IngestException("Invalid JSON policy export in PDF: expected a complete JSON object with nodes and edges.");
            }
            String json = sanitizeJson(text.substring(objectStart, objectEnd + 1));
            return jsonPolicyParser.parse(json);
        }
        return csvPolicyParser.parse(text);
    }

    private String extractText(byte[] content) {
        try (PDDocument document = Loader.loadPDF(content)) {
            PDFTextStripper stripper = new PDFTextStripper();
            return stripper.getText(document);
        } catch (InvalidPasswordException ex) {
            throw new IngestException("PDF is password-protected and cannot be imported. Upload an unprotected PDF.");
        } catch (IOException | IllegalArgumentException ex) {
            throw new IngestException("Invalid or unreadable PDF file. Upload a valid text-based PDF containing a JSON or CSV policy export.");
        }
    }

    static String sanitizeJson(String source) {
        StringBuilder out = new StringBuilder(source.length());
        boolean inString = false;
        boolean escaped = false;
        boolean pendingSpace = false;
        boolean stringHasContent = false;

        for (int i = 0; i < source.length(); i++) {
            char c = source.charAt(i);
            if (!inString) {
                if (c == '"') {
                    inString = true;
                    stringHasContent = false;
                    pendingSpace = false;
                    out.append(c);
                } else if (!isPdfWhitespace(c)) {
                    out.append(c);
                }
                continue;
            }

            if (escaped) {
                if (pendingSpace && stringHasContent) {
                    out.append(' ');
                }
                pendingSpace = false;
                out.append(c);
                stringHasContent = true;
                escaped = false;
                continue;
            }

            if (c == '\\') {
                if (pendingSpace && stringHasContent) {
                    out.append(' ');
                }
                pendingSpace = false;
                out.append(c);
                stringHasContent = true;
                escaped = true;
                continue;
            }

            if (c == '"') {
                pendingSpace = false;
                inString = false;
                out.append(c);
                continue;
            }

            if (isPdfWhitespace(c)) {
                pendingSpace = true;
                continue;
            }

            if (pendingSpace && stringHasContent) {
                out.append(' ');
            }
            pendingSpace = false;
            out.append(c);
            stringHasContent = true;
        }
        return out.toString();
    }

    private static boolean isPdfWhitespace(char c) {
        return Character.isWhitespace(c) || Character.isSpaceChar(c);
    }
}
