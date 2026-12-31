package com.rbacauditor.ingest;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.rbacauditor.graph.EdgeType;
import com.rbacauditor.graph.NodeType;
import com.rbacauditor.graph.Sensitivity;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PolicyIngestParsersTest {

    private final JsonPolicyParser jsonParser = new JsonPolicyParser(new ObjectMapper());
    private final CsvPolicyParser csvParser = new CsvPolicyParser();
    private final PdfPolicyParser pdfParser = new PdfPolicyParser(jsonParser, csvParser);

    @Test
    void parsesJsonWithAliasesDefaultsAndAutoCreatedNodes() {
        String json = """
                {
                  "nodes": [
                    { "externalId": "user:alice", "label": "Alice" },
                    { "id": "role:admin", "nodeType": "role", "sensitivity": "critical", "label": "Admin" }
                  ],
                  "edges": [
                    { "from": "user:alice", "to": "role:admin", "edgeType": "assumes" },
                    { "source": "role:admin", "target": "resource:prod_db", "type": "CAN_ADMIN" },
                    { "source": "user:alice", "target": "role:admin", "type": "ASSUMES" },
                    { "source": "user:alice", "target": "group:ops", "type": "MEMBER_OF" }
                  ],
                  "exportedBy": "ignored-extra-field"
                }
                """;

        ParsedPolicy parsed = jsonParser.parse(json);

        assertThat(parsed.graph().nodes()).hasSize(4);
        assertThat(parsed.graph().edges()).hasSize(3);
        assertThat(parsed.warnings())
                .anyMatch(w -> w.contains("Auto-created missing node 'resource:prod_db'") && w.contains("RESOURCE"))
                .anyMatch(w -> w.contains("Auto-created missing node 'group:ops'"))
                .anyMatch(w -> w.contains("Skipped duplicate edge user:alice -[ASSUMES]-> role:admin"));

        var alice = parsed.graph().nodeIndex().get("user:alice");
        assertThat(alice.nodeType()).isEqualTo(NodeType.USER);
        assertThat(alice.sensitivity()).isEqualTo(Sensitivity.LOW);
        assertThat(alice.label()).isEqualTo("Alice");

        var admin = parsed.graph().nodeIndex().get("role:admin");
        assertThat(admin.nodeType()).isEqualTo(NodeType.ROLE);
        assertThat(admin.sensitivity()).isEqualTo(Sensitivity.CRITICAL);
        assertThat(admin.label()).isEqualTo("Admin");

        var created = parsed.graph().nodeIndex().get("resource:prod_db");
        assertThat(created.sensitivity()).isEqualTo(Sensitivity.LOW);
        assertThat(created.label()).isEqualTo("resource:prod_db");
    }

    @Test
    void rejectsMalformedJsonAndInvalidReferences() {
        assertThatThrownBy(() -> jsonParser.parse("{ not-json"))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("Invalid JSON policy export");

        assertThatThrownBy(() -> jsonParser.parse("""
                {"nodes":[{"id":"user:a","type":"ALIEN"}],"edges":[]}
                """))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("unknown node type 'ALIEN'");

        assertThatThrownBy(() -> jsonParser.parse("""
                {"nodes":[{"id":"user:a","type":"USER"},{"id":"user:a","type":"USER"}]}
                """))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("Duplicate node id 'user:a'");

        assertThatThrownBy(() -> jsonParser.parse("""
                {"edges":[{"source":"user:a","target":"mystery:thing","type":"ASSUMES"}]}
                """))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("cannot be inferred");

        assertThatThrownBy(() -> jsonParser.parse("""
                {"nodes":[{"id":"user:a","type":"USER"}],"edges":[{"source":"user:a","target":"role:x","type":"TELEPORTS"}]}
                """))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("unknown edge type 'TELEPORTS'");

        assertThatThrownBy(() -> jsonParser.parse("{}"))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("contains no nodes or edges");
    }

    @Test
    void parsesEdgeCentricCsvWithNodeMetadataAndQuotedLabels() {
        String csv = """
                \uFEFFSource,Source Type,Source Sensitivity,Source Label,Target,Target Type,Target Sensitivity,Target Label,Edge Type
                user:alice,USER,LOW,"Rivera, Alice",group:ops,,,Operations,MEMBER_OF
                group:ops,GROUP,LOW,Operations,role:admin,ROLE,CRITICAL,Admin,member_of
                role:admin,,,Admin,resource:prod_db,RESOURCE,CRITICAL,Production DB,CAN_ADMIN
                """;

        ParsedPolicy parsed = csvParser.parse(csv);

        assertThat(parsed.warnings()).isEmpty();
        assertThat(parsed.graph().nodes()).hasSize(4);
        assertThat(parsed.graph().edges()).hasSize(3);
        assertThat(parsed.graph().nodeIndex().get("user:alice").label()).isEqualTo("Rivera, Alice");
        assertThat(parsed.graph().nodeIndex().get("role:admin").label()).isEqualTo("Admin");
        assertThat(parsed.graph().nodeIndex().get("role:admin").sensitivity()).isEqualTo(Sensitivity.CRITICAL);
        assertThat(parsed.graph().edges()).anyMatch(e -> e.edgeType() == EdgeType.CAN_ADMIN);
    }

    @Test
    void rejectsCsvConflictsMissingColumnsAndBadRows() {
        assertThatThrownBy(() -> csvParser.parse("source,target\nuser:a,role:b\n"))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("must include the columns");

        assertThatThrownBy(() -> csvParser.parse("""
                source,source_type,target,edge_type
                user:alice,USER,role:admin,ASSUMES
                user:alice,ROLE,role:other,ASSUMES
                """))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("CSV row 3")
                .hasMessageContaining("conflicting type");

        assertThatThrownBy(() -> csvParser.parse("""
                source,target,edge_type
                user:alice,,ASSUMES
                """))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("CSV row 2")
                .hasMessageContaining("target");

        assertThatThrownBy(() -> csvParser.parse("""
                source,source_type,source_sensitivity,target,edge_type
                user:alice,USER,LOW,role:admin,ASSUMES
                user:alice,USER,CRITICAL,role:other,ASSUMES
                """))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("conflicting sensitivity");

        assertThatThrownBy(() -> csvParser.parse("""
                source,target,edge_type
                mystery:thing,user:a,ASSUMES
                """))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("cannot infer node type");

        assertThatThrownBy(() -> csvParser.parse("""
                source,target,edge_type
                user:alice,role:admin,FLY
                """))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("CSV row 2")
                .hasMessageContaining("unknown edge type 'FLY'");

        assertThatThrownBy(() -> csvParser.parse("source,target,edge_type\n"))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("no data rows");
    }

    @Test
    void ingestServiceDetectsFormatFromHintFilenameOrContentType() {
        PolicyIngestService service = new PolicyIngestService(jsonParser, csvParser, pdfParser);
        assertThat(service.detectFormat("export.csv", "application/json", null)).isEqualTo(PolicyIngestService.Format.CSV);
        assertThat(service.detectFormat("export.JSON", null, null)).isEqualTo(PolicyIngestService.Format.JSON);
        assertThat(service.detectFormat("export.pdf", null, null)).isEqualTo(PolicyIngestService.Format.PDF);
        assertThat(service.detectFormat(null, "application/json", null)).isEqualTo(PolicyIngestService.Format.JSON);
        assertThat(service.detectFormat(null, "application/pdf", null)).isEqualTo(PolicyIngestService.Format.PDF);
        assertThat(service.detectFormat("x.txt", "text/plain", "csv")).isEqualTo(PolicyIngestService.Format.CSV);
        assertThat(service.detectFormat("x.txt", "text/plain", "pdf")).isEqualTo(PolicyIngestService.Format.PDF);
        assertThatThrownBy(() -> service.detectFormat("export.txt", "text/plain", null))
                .isInstanceOf(IngestException.class)
                .hasMessageContaining("Unsupported file type");

        String json = "{\"nodes\":[{\"id\":\"user:a\",\"type\":\"USER\"},{\"id\":\"role:admin\",\"type\":\"ROLE\",\"sensitivity\":\"CRITICAL\"}],\"edges\":[{\"source\":\"user:a\",\"target\":\"role:admin\",\"type\":\"ASSUMES\"}]}";
        ParsedPolicy parsed = service.parse(json.getBytes(java.nio.charset.StandardCharsets.UTF_8), "export.json", "application/json", null);
        assertThat(parsed.graph().edges()).hasSize(1);
    }
}
