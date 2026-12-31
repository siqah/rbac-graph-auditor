package com.rbacauditor.web;

import com.rbacauditor.snapshot.domain.Snapshot;
import com.rbacauditor.workspace.domain.Workspace;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties =
        "spring.datasource.url=jdbc:h2:mem:rbac_evidence_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1")
@AutoConfigureMockMvc
@ActiveProfiles("test")
class EvidenceIntegrationTest {

    private static final String POLICY_JSON = """
            {
              "nodes": [
                {"id":"user:alice","type":"USER","label":"Alice, \\"Lead\\""},
                {"id":"group:ops","type":"GROUP","label":"Ops"},
                {"id":"role:admin","type":"ROLE","label":"Admin","sensitivity":"CRITICAL"},
                {"id":"resource:prod_db","type":"RESOURCE","label":"Prod DB","sensitivity":"CRITICAL"}
              ],
              "edges": [
                {"source":"user:alice","target":"group:ops","type":"MEMBER_OF"},
                {"source":"group:ops","target":"role:admin","type":"ASSUMES"},
                {"source":"role:admin","target":"resource:prod_db","type":"CAN_ADMIN"}
              ]
            }
            """;

    private static final String CLEAN_POLICY_JSON = """
            {
              "nodes": [
                {"id":"user:bob","type":"USER","label":"Bob"},
                {"id":"role:viewer","type":"ROLE","label":"Viewer"},
                {"id":"resource:wiki","type":"RESOURCE","label":"Wiki","sensitivity":"LOW"}
              ],
              "edges": [
                {"source":"user:bob","target":"role:viewer","type":"ASSUMES"},
                {"source":"role:viewer","target":"resource:wiki","type":"CAN_READ"}
              ]
            }
            """;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void evidenceReportAndCsvExportIncludeProofPathsAuditAndTenantIsolation() throws Exception {
        Session owner = register("Evidence-Owner-" + System.nanoTime() + "@Example.com",
                "Evidence, \"Quoted\" Workspace", "Ada Auditor");
        Session viewer = register("Evidence-Viewer-" + System.nanoTime() + "@Example.com",
                "Viewer Home", "Vera Viewer");
        Session outsider = register("Evidence-Outsider-" + System.nanoTime() + "@Example.com",
                "Outsider Home", "Oscar Outsider");
        String workspaceId = owner.workspaceId();

        postJson("/api/workspaces/" + workspaceId + "/members", owner.token(),
                body(Map.of("email", viewer.email(), "role", "VIEWER")), 201);

        JsonNode ingested = upload(owner.token(), workspaceId, "evidence.json",
                "Baseline, \"Q1\"", POLICY_JSON, 201);
        String snapshotId = ingested.at("/snapshot/id").asText();

        // Unauthenticated, foreign, and missing snapshots never expose evidence.
        mockMvc.perform(get("/api/snapshots/{id}/evidence", snapshotId))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/snapshots/{id}/evidence.csv", snapshotId))
                .andExpect(status().isUnauthorized());
        getJson("/api/snapshots/" + snapshotId + "/evidence", outsider.token(), 404);
        mockMvc.perform(get("/api/snapshots/{id}/evidence.csv", snapshotId)
                        .cookie(new Cookie("rbac_access", outsider.token())))
                .andExpect(status().isNotFound());
        getJson("/api/snapshots/" + UUID.randomUUID() + "/evidence", owner.token(), 404);

        // Any member (including VIEWER) can generate the JSON evidence pack.
        JsonNode evidence = getJson("/api/snapshots/" + snapshotId + "/evidence", viewer.token(), 200);
        assertThat(evidence.get("generatedAt").asText()).isNotBlank();
        assertThat(evidence.at("/workspace/id").asText()).isEqualTo(workspaceId);
        assertThat(evidence.at("/workspace/name").asText()).isEqualTo("Evidence, \"Quoted\" Workspace");
        assertThat(evidence.at("/generatedBy/userId").asText()).isEqualTo(viewer.userId());
        assertThat(evidence.at("/generatedBy/email").asText()).isEqualTo(viewer.email());
        assertThat(evidence.at("/generatedBy/displayName").asText()).isEqualTo("Vera Viewer");
        assertThat(evidence.at("/generatedBy/role").asText()).isEqualTo("VIEWER");
        assertThat(evidence.at("/snapshot/id").asText()).isEqualTo(snapshotId);
        assertThat(evidence.at("/snapshot/label").asText()).isEqualTo("Baseline, \"Q1\"");
        assertThat(evidence.at("/snapshot/source").asText()).isEqualTo("upload_json");
        int totalFindings = evidence.at("/summary/totalFindings").asInt();
        assertThat(totalFindings).isPositive();
        assertThat(evidence.get("findings")).hasSize(totalFindings);
        assertThat(evidence.get("blastRadius")).isNotEmpty();
        for (JsonNode finding : evidence.get("findings")) {
            assertThat(finding.get("id").asText()).isNotBlank();
            assertThat(finding.get("key").asText()).isNotBlank();
            assertThat(finding.at("/path/edges")).isNotEmpty();
            assertThat(finding.at("/path/nodes")).isNotEmpty();
        }

        // CSV export is downloadable, escapes commas/quotes/newlines, and includes one row
        // per finding with a readable proof path.
        MvcResult csvResult = mockMvc.perform(get("/api/snapshots/{id}/evidence.csv", snapshotId)
                        .cookie(new Cookie("rbac_access", viewer.token())))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(csvResult.getResponse().getContentType()).startsWith("text/csv");
        String fileName = "evidence-baseline-q1-" + snapshotId.substring(0, 8) + ".csv";
        assertThat(csvResult.getResponse().getHeader("Content-Disposition"))
                .isEqualTo("attachment; filename=\"" + fileName + "\"");
        String csv = csvResult.getResponse().getContentAsString(StandardCharsets.UTF_8);

        CSVFormat parseFormat = CSVFormat.DEFAULT.builder()
                .setHeader()
                .setSkipHeaderRecord(true)
                .setIgnoreEmptyLines(false)
                .get();
        List<String> expectedHeaders = List.of(
                "workspace_id", "workspace_name", "snapshot_id", "snapshot_label",
                "snapshot_created_at", "snapshot_source", "generated_at", "generated_by",
                "finding_id", "finding_key", "finding_type", "severity", "title",
                "source_external_id", "target_external_id", "path_nodes", "proof_path", "description");
        List<String> allProofPaths = new java.util.ArrayList<>();
        try (CSVParser parser = CSVParser.parse(csv, parseFormat)) {
            assertThat(parser.getHeaderNames()).containsExactlyElementsOf(expectedHeaders);
            List<CSVRecord> records = parser.getRecords();
            assertThat(records).hasSize(totalFindings);
            Map<String, CSVRecord> byFindingId = new HashMap<>();
            for (CSVRecord record : records) {
                byFindingId.put(record.get("finding_id"), record);
                allProofPaths.add(record.get("proof_path"));
            }
            for (JsonNode finding : evidence.get("findings")) {
                CSVRecord row = byFindingId.get(finding.get("id").asText());
                assertThat(row).as("CSV row for finding " + finding.get("key").asText()).isNotNull();
                assertThat(row.get("workspace_id")).isEqualTo(workspaceId);
                assertThat(row.get("workspace_name")).isEqualTo("Evidence, \"Quoted\" Workspace");
                assertThat(row.get("snapshot_id")).isEqualTo(snapshotId);
                assertThat(row.get("snapshot_label")).isEqualTo("Baseline, \"Q1\"");
                assertThat(row.get("snapshot_source")).isEqualTo("upload_json");
                assertThat(row.get("generated_by")).isEqualTo(viewer.email());
                assertThat(row.get("finding_key")).isEqualTo(finding.get("key").asText());
                assertThat(row.get("finding_type")).isEqualTo(finding.get("findingType").asText());
                assertThat(row.get("severity")).isEqualTo(finding.get("severity").asText());
                assertThat(row.get("title")).isEqualTo(finding.get("title").asText());
                assertThat(row.get("description")).isEqualTo(finding.get("description").asText());
                assertThat(row.get("source_external_id")).isEqualTo(finding.get("sourceExternalId").asText());
                String expectedTarget = finding.get("targetExternalId").isNull()
                        ? "" : finding.get("targetExternalId").asText();
                assertThat(row.get("target_external_id")).isEqualTo(expectedTarget);

                List<String> nodeTrail = new java.util.ArrayList<>();
                Map<String, String> labels = new HashMap<>();
                for (JsonNode node : finding.at("/path/nodes")) {
                    String externalId = node.get("externalId").asText();
                    nodeTrail.add(externalId);
                    labels.put(externalId, node.get("label").asText());
                }
                assertThat(row.get("path_nodes")).isEqualTo(String.join(" -> ", nodeTrail));
                List<String> hops = new java.util.ArrayList<>();
                for (JsonNode edge : finding.at("/path/edges")) {
                    String source = edge.get("source").asText();
                    String target = edge.get("target").asText();
                    hops.add(source + " (" + labels.get(source) + ") -["
                            + edge.get("edgeType").asText() + "]-> " + target + " (" + labels.get(target) + ")");
                }
                assertThat(row.get("proof_path")).isEqualTo(String.join("; ", hops));
            }
        }
        String joinedProofs = String.join(" || ", allProofPaths);
        assertThat(joinedProofs).contains("-[MEMBER_OF]->")
                .contains("-[ASSUMES]->").contains("-[CAN_ADMIN]->")
                .contains("user:alice (Alice, \"Lead\")")
                .contains("resource:prod_db (Prod DB)");

        // The CSV download records an evidence.exported audit entry for the acting viewer;
        // reading the JSON evidence pack does not.
        JsonNode audit = getJson("/api/workspaces/" + workspaceId + "/audit-logs", owner.token(), 200);
        JsonNode exported = findAudit(audit, "evidence.exported");
        assertThat(exported.get("actorUserId").asText()).isEqualTo(viewer.userId());
        assertThat(exported.get("actorLabel").asText()).isEqualTo(viewer.email());
        assertThat(exported.get("entityType").asText()).isEqualTo("snapshot");
        assertThat(exported.get("entityId").asText()).isEqualTo(snapshotId);
        assertThat(exported.at("/metadata/format").asText()).isEqualTo("csv");
        assertThat(exported.at("/metadata/snapshotLabel").asText()).isEqualTo("Baseline, \"Q1\"");
        assertThat(exported.at("/metadata/findingCount").asInt()).isEqualTo(totalFindings);
        assertThat(exported.at("/metadata/rowCount").asInt()).isEqualTo(totalFindings);
        assertThat(exported.at("/metadata/fileName").asText()).isEqualTo(fileName);
        int exportedCount = 0;
        for (JsonNode entry : audit.get("items")) {
            if ("evidence.exported".equals(entry.get("action").asText())) {
                exportedCount++;
            }
        }
        assertThat(exportedCount).isEqualTo(1);

        // A snapshot with no findings still exports a header-only CSV and a zero-row audit entry.
        JsonNode clean = upload(owner.token(), workspaceId, "clean.json", "Clean Snapshot", CLEAN_POLICY_JSON, 201);
        String cleanId = clean.at("/snapshot/id").asText();
        MvcResult cleanCsvResult = mockMvc.perform(get("/api/snapshots/{id}/evidence.csv", cleanId)
                        .cookie(new Cookie("rbac_access", owner.token())))
                .andExpect(status().isOk())
                .andReturn();
        String cleanCsv = cleanCsvResult.getResponse().getContentAsString(StandardCharsets.UTF_8);
        try (CSVParser parser = CSVParser.parse(cleanCsv, parseFormat)) {
            assertThat(parser.getHeaderNames()).containsExactlyElementsOf(expectedHeaders);
            assertThat(parser.getRecords()).isEmpty();
        }
        JsonNode auditAfterClean = getJson("/api/workspaces/" + workspaceId + "/audit-logs", owner.token(), 200);
        boolean foundCleanExport = false;
        for (JsonNode entry : auditAfterClean.get("items")) {
            if ("evidence.exported".equals(entry.get("action").asText())
                    && cleanId.equals(entry.get("entityId").asText())) {
                foundCleanExport = true;
                assertThat(entry.at("/metadata/findingCount").asInt()).isZero();
                assertThat(entry.at("/metadata/rowCount").asInt()).isZero();
            }
        }
        assertThat(foundCleanExport).isTrue();
    }

    private JsonNode findAudit(JsonNode entries, String action) {
        for (JsonNode entry : entries.get("items")) {
            if (action.equals(entry.get("action").asText())) {
                return entry;
            }
        }
        throw new AssertionError("No audit entry with action " + action);
    }

    private JsonNode upload(String token, String workspaceId, String filename, String label,
                            String content, int expectedStatus) throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", filename, MediaType.APPLICATION_JSON_VALUE, content.getBytes(StandardCharsets.UTF_8));
        MockHttpServletRequestBuilder request = multipart(
                HttpMethod.POST, "/api/workspaces/{workspaceId}/snapshots", workspaceId)
                .file(file)
                .param("label", label)
                .cookie(new Cookie("rbac_access", token));
        MvcResult result = mockMvc.perform(request)
                .andExpect(status().is(expectedStatus))
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private Session register(String email, String workspaceName, String displayName) throws Exception {
        String requestBody = objectMapper.writeValueAsString(Map.of(
                "email", email,
                "password", "StrongPass123",
                "displayName", displayName,
                "workspaceName", workspaceName));
        MvcResult result = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(requestBody))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode response = objectMapper.readTree(result.getResponse().getContentAsString());
        String token = null;
        for (String header : result.getResponse().getHeaders("Set-Cookie")) {
            if (header.startsWith("rbac_access=")) {
                token = cookieValue(header);
            }
        }
        assertThat(token).isNotBlank();
        return new Session(token, response.get("activeWorkspaceId").asText(),
                response.at("/user/id").asText(), email.toLowerCase());
    }

    private String body(Map<String, Object> payload) throws Exception {
        return objectMapper.writeValueAsString(payload);
    }

    private JsonNode getJson(String url, String token, int expectedStatus) throws Exception {
        MvcResult result = mockMvc.perform(get(url).cookie(new Cookie("rbac_access", token)))
                .andExpect(status().is(expectedStatus))
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private JsonNode postJson(String url, String token, String requestBody, int expectedStatus) throws Exception {
        MockHttpServletRequestBuilder request = post(url)
                .contentType(MediaType.APPLICATION_JSON)
                .cookie(new Cookie("rbac_access", token));
        if (requestBody != null) {
            request.content(requestBody);
        }
        MvcResult result = mockMvc.perform(request)
                .andExpect(status().is(expectedStatus))
                .andReturn();
        String content = result.getResponse().getContentAsString();
        return content.isBlank() ? objectMapper.nullNode() : objectMapper.readTree(content);
    }

    private String cookieValue(String setCookieHeader) {
        int start = setCookieHeader.indexOf('=') + 1;
        int end = setCookieHeader.indexOf(';');
        return end > start ? setCookieHeader.substring(start, end) : setCookieHeader.substring(start);
    }

    private record Session(String token, String workspaceId, String userId, String email) {
    }
}
