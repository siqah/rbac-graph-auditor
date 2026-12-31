package com.rbacauditor.ingest;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.rbacauditor.graph.EdgeType;
import com.rbacauditor.graph.NodeType;
import com.rbacauditor.graph.Sensitivity;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PdfPolicyParserTest {

    private final JsonPolicyParser jsonParser = new JsonPolicyParser(new ObjectMapper());
    private final CsvPolicyParser csvParser = new CsvPolicyParser();
    private final PdfPolicyParser pdfParser = new PdfPolicyParser(jsonParser, csvParser);

    @Test
    void parsesPdfWithWrappedJsonAndSurroundingPageText() throws Exception {
        byte[] pdf = PdfTestDocuments.fromLines(
                "Cobalt Health access export",
                "Page 1 of 2",
                "{",
                "\"nodes\": [",
                "{ \"id\": \"user:diego.alvarez\", \"type\": \"USER\", \"label\": \"Diego",
                "Alvarez\", \"sensitivity\": \"LOW\" },",
                "{ \"id\": \"role:platform-admin\", \"type\": \"ROLE\", \"label\": \"Platform",
                "Administrator\", \"sensitivity\": \"CRITICAL\" },",
                "{ \"id\": \"resource:patient-records\", \"type\": \"RESOURCE\", \"label\": \"Patient",
                "Records\", \"sensitivity\": \"CRITICAL\" }",
                "],",
                "\"edges\": [",
                "{ \"source\": \"user:diego.alvarez\", \"target\": \"role:platform-admin\", \"type\": \"ASSUMES\" },",
                "{ \"source\": \"role:platform-admin\", \"target\": \"resource:patient-records\", \"type\": \"CAN_ADMIN\" }",
                "]",
                "}",
                "Confidential - page 2"
        );

        ParsedPolicy parsed = pdfParser.parse(pdf);

        assertThat(parsed.warnings()).isEmpty();
        assertThat(parsed.graph().nodes()).hasSize(3);
        assertThat(parsed.graph().edges()).hasSize(2);
        var user = parsed.graph().nodeIndex().get("user:diego.alvarez");
        assertThat(user.nodeType()).isEqualTo(NodeType.USER);
        assertThat(user.label()).isEqualTo("Diego Alvarez");
        assertThat(parsed.graph().nodeIndex().get("role:platform-admin").label())
                .isEqualTo("Platform Administrator");
        assertThat(parsed.graph().nodeIndex().get("resource:patient-records").sensitivity())
                .isEqualTo(Sensitivity.CRITICAL);
        assertThat(parsed.graph().edges()).anyMatch(e -> e.edgeType() == EdgeType.CAN_ADMIN);
    }

    @Test
    void parsesCsvTextFromPdf() throws Exception {
        byte[] pdf = PdfTestDocuments.fromLines(
                "source,target,edge_type,source_label,target_label,target_sensitivity",
                "user:alice,role:admin,ASSUMES,Alice,Admin,CRITICAL",
                "role:admin,resource:prod_db,CAN_ADMIN,Admin,Prod DB,CRITICAL"
        );

        ParsedPolicy parsed = pdfParser.parse(pdf);

        assertThat(parsed.graph().nodes()).hasSize(3);
        assertThat(parsed.graph().edges()).hasSize(2);
        assertThat(parsed.graph().nodeIndex().get("role:admin").label()).isEqualTo("Admin");
        assertThat(parsed.graph().nodeIndex().get("resource:prod_db").sensitivity())
                .isEqualTo(Sensitivity.CRITICAL);
        assertThat(parsed.graph().edges()).anyMatch(e -> e.edgeType() == EdgeType.CAN_ADMIN);
    }

    @Test
    void sanitizeJsonCollapsesWhitespaceOnlyInsideStringsAndPreservesEscapes() {
        String raw = """
                {
                  "label": "Diego
                   Alvarez",
                  "note": "Line\\nBreak and \\"quote\\"",
                  "id": "user:test"
                }
                """;

        assertThat(PdfPolicyParser.sanitizeJson(raw))
                .isEqualTo("{\"label\":\"Diego Alvarez\",\"note\":\"Line\\nBreak and \\\"quote\\\"\",\"id\":\"user:test\"}");
    }

    @Test
    void rejectsBlankInvalidAndEncryptedPdfs() throws Exception {
        assertThatThrownBy(() -> pdfParser.parse(PdfTestDocuments.blank()))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("no extractable text");

        assertThatThrownBy(() -> pdfParser.parse("not a pdf".getBytes(StandardCharsets.UTF_8)))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("Invalid or unreadable PDF");

        byte[] encrypted = PdfTestDocuments.encrypted("{\"nodes\":[],\"edges\":[]}");
        assertThatThrownBy(() -> pdfParser.parse(encrypted))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("password-protected");
    }
}
