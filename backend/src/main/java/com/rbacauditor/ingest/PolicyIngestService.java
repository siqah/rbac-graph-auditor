package com.rbacauditor.ingest;

import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.util.Locale;

@Service
public class PolicyIngestService {

    public static final int MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

    public enum Format {
        JSON,
        CSV,
        PDF
    }

    private final JsonPolicyParser jsonPolicyParser;
    private final CsvPolicyParser csvPolicyParser;
    private final PdfPolicyParser pdfPolicyParser;

    public PolicyIngestService(JsonPolicyParser jsonPolicyParser, CsvPolicyParser csvPolicyParser,
                               PdfPolicyParser pdfPolicyParser) {
        this.jsonPolicyParser = jsonPolicyParser;
        this.csvPolicyParser = csvPolicyParser;
        this.pdfPolicyParser = pdfPolicyParser;
    }

    public ParsedPolicy parse(byte[] content, String filename, String contentType, String formatHint) {
        if (content == null || content.length == 0) {
            throw new IngestException("Uploaded file is empty.");
        }
        if (content.length > MAX_UPLOAD_BYTES) {
            throw new IngestException("File is too large. Maximum upload size is 5 MB.");
        }
        Format format = detectFormat(filename, contentType, formatHint);
        if (format == Format.PDF) {
            return pdfPolicyParser.parse(content);
        }
        String text = new String(content, StandardCharsets.UTF_8);
        return format == Format.JSON ? jsonPolicyParser.parse(text) : csvPolicyParser.parse(text);
    }

    public Format detectFormat(String filename, String contentType, String formatHint) {
        if (formatHint != null && !formatHint.isBlank()) {
            return switch (formatHint.trim().toLowerCase(Locale.ROOT)) {
                case "json" -> Format.JSON;
                case "csv" -> Format.CSV;
                case "pdf" -> Format.PDF;
                default -> throw new IngestException("Unsupported format '" + formatHint + "'. Use json, csv or pdf.");
            };
        }
        if (filename != null) {
            String lower = filename.toLowerCase(Locale.ROOT);
            if (lower.endsWith(".json")) {
                return Format.JSON;
            }
            if (lower.endsWith(".csv")) {
                return Format.CSV;
            }
            if (lower.endsWith(".pdf")) {
                return Format.PDF;
            }
        }
        if (contentType != null) {
            String lower = contentType.toLowerCase(Locale.ROOT);
            if (lower.contains("json")) {
                return Format.JSON;
            }
            if (lower.contains("csv")) {
                return Format.CSV;
            }
            if (lower.contains("pdf")) {
                return Format.PDF;
            }
        }
        throw new IngestException("Unsupported file type. Upload a .json, .csv or .pdf policy export.");
    }
}
