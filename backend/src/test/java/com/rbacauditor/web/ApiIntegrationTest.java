package com.rbacauditor.web;

import com.rbacauditor.ingest.PdfTestDocuments;
import com.rbacauditor.workspace.domain.Workspace;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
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
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ApiIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    private String lastAccessToken;
    private String lastRefreshToken;

    @Test
    void demoWorkspaceSupportsAnalysisDriftSimulationAndTenantIsolation() throws Exception {
        JsonNode demo = postJson("/api/auth/demo", null, null, 200);
        String token = lastAccessToken;
        assertThat(token).isNotBlank();
        assertThat(demo.has("token")).isFalse();
        String workspaceId = demo.get("activeWorkspaceId").asText();
        assertThat(demo.at("/user/displayName").asText()).isEqualTo("Demo Analyst");

        // Session endpoint requires a valid token.
        mockMvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer invalid-token"))
                .andExpect(status().isUnauthorized());
        JsonNode me = getJson("/api/auth/me", token, 200);
        assertThat(me.at("/workspaces/0/id").asText()).isEqualTo(workspaceId);

        // Demo seeds two snapshots: newest first (post-change), then baseline.
        JsonNode snapshots = getJson("/api/workspaces/" + workspaceId + "/snapshots", token, 200);
        assertThat(snapshots.get("items")).hasSize(2);
        assertThat(snapshots.get("page").asInt()).isZero();
        assertThat(snapshots.get("size").asInt()).isEqualTo(50);
        assertThat(snapshots.get("totalItems").asLong()).isEqualTo(2);
        assertThat(snapshots.get("totalPages").asInt()).isEqualTo(1);
        assertThat(snapshots.get("hasNext").asBoolean()).isFalse();
        assertThat(snapshots.get("hasPrevious").asBoolean()).isFalse();
        JsonNode current = snapshots.at("/items/0");
        JsonNode baseline = snapshots.at("/items/1");
        String currentId = current.get("id").asText();
        String baselineId = baseline.get("id").asText();
        assertThat(current.get("label").asText()).contains("post-change");
        assertThat(baseline.get("label").asText()).contains("baseline");
        assertThat(current.get("totalNodes").asInt()).isEqualTo(60);
        assertThat(current.get("totalEdges").asInt()).isEqualTo(68);
        assertThat(baseline.get("totalNodes").asInt()).isEqualTo(60);
        assertThat(baseline.get("totalEdges").asInt()).isEqualTo(66);

        // Graph view exposes persisted edge ids alongside external ids.
        JsonNode graph = getJson("/api/snapshots/" + currentId + "/graph", token, 200);
        assertThat(graph.get("nodes")).hasSize(60);
        assertThat(graph.get("edges")).hasSize(68);
        JsonNode breakGlassEdge = findEdge(graph, "role:deployer", "policy:BreakGlass");
        long breakGlassEdgeId = breakGlassEdge.get("id").asLong();

        // Current snapshot analysis.
        JsonNode analysis = getJson("/api/snapshots/" + currentId + "/analysis", token, 200);
        assertThat(analysis.at("/summary/criticalEscalationPaths").asInt()).isEqualTo(65);
        assertThat(analysis.at("/summary/highEscalationPaths").asInt()).isEqualTo(56);
        assertThat(analysis.at("/summary/cycles").asInt()).isZero();
        assertThat(analysis.at("/summary/shadowAdmins").asInt()).isEqualTo(9);
        assertThat(analysis.at("/summary/totalFindings").asInt()).isEqualTo(130);
        assertThat(analysis.get("findings")).hasSize(130);
        assertThat(analysis.at("/blastRadius")).hasSize(14);
        assertThat(analysis.at("/blastRadius/0/reachableResources").asInt()).isEqualTo(11);
        assertThat(analysis.at("/blastRadius/0/criticalResources").asInt()).isEqualTo(5);
        JsonNode persistedFinding = analysis.get("findings").get(0);
        assertThat(persistedFinding.get("id").asText()).isNotBlank();
        assertThat(persistedFinding.get("key").asText()).isNotBlank();
        assertThat(persistedFinding.at("/path/nodes").size()).isGreaterThan(1);

        // Baseline snapshot contains the circular inheritance finding.
        JsonNode baselineAnalysis = getJson("/api/snapshots/" + baselineId + "/analysis", token, 200);
        assertThat(baselineAnalysis.at("/summary/cycles").asInt()).isEqualTo(1);
        assertThat(baselineAnalysis.at("/summary/criticalEscalationPaths").asInt()).isEqualTo(45);
        JsonNode cycle = null;
        for (JsonNode finding : baselineAnalysis.get("findings")) {
            if (finding.get("findingType").asText().equals("CYCLE")) {
                cycle = finding;
            }
        }
        assertThat(cycle).isNotNull();
        assertThat(cycle.get("severity").asText()).isEqualTo("HIGH");
        assertThat(cycle.at("/path/edges")).hasSize(2);

        // Drift report attributes every new path to added edges and the resolved cycle to a removed edge.
        JsonNode drift = getJson("/api/workspaces/" + workspaceId + "/drift?base=" + baselineId + "&compare=" + currentId, token, 200);
        JsonNode driftSummary = drift.get("summary");
        assertThat(driftSummary.get("addedEdgeCount").asInt()).isEqualTo(3);
        assertThat(driftSummary.get("removedEdgeCount").asInt()).isEqualTo(1);
        assertThat(driftSummary.get("newCriticalEscalationPathCount").asInt()).isEqualTo(20);
        assertThat(driftSummary.get("newHighEscalationPathCount").asInt()).isZero();
        assertThat(driftSummary.get("resolvedCycleCount").asInt()).isEqualTo(1);
        assertThat(driftSummary.get("resolvedEscalationPathCount").asInt()).isZero();
        assertThat(driftSummary.get("newFindingCount").asInt()).isEqualTo(20);
        assertThat(driftSummary.get("resolvedFindingCount").asInt()).isEqualTo(1);
        assertThat(driftSummary.get("persistingFindingCount").asInt()).isEqualTo(110);
        assertThat(drift.get("addedEdges")).hasSize(3);
        assertThat(drift.get("removedEdges")).hasSize(1);
        assertThat(drift.get("newFindings")).hasSize(20);
        assertThat(drift.get("resolvedFindings")).hasSize(1);

        List<String> addedTriples = new ArrayList<>();
        for (JsonNode edge : drift.get("addedEdges")) {
            addedTriples.add(edge.get("source").asText() + "|" + edge.get("target").asText() + "|" + edge.get("edgeType").asText());
        }
        assertThat(addedTriples).containsExactlyInAnyOrder(
                "group:qa|role:deployer|MEMBER_OF",
                "role:deployer|policy:BreakGlass|GRANTS",
                "role:billing_read|role:billing_write|ASSUMES");

        JsonNode qaBreakGlassFinding = null;
        for (JsonNode wrapper : drift.get("newFindings")) {
            JsonNode finding = wrapper.get("finding");
            if (finding.get("sourceExternalId").asText().equals("user:intern_maya")
                    && "role:iam_admin".equals(finding.get("targetExternalId").asText())) {
                qaBreakGlassFinding = wrapper;
            }
        }
        assertThat(qaBreakGlassFinding).as("QA intern should gain a new critical path to IAM Administrator").isNotNull();
        assertThat(qaBreakGlassFinding.get("triggeringEdges")).hasSize(2);
        JsonNode resolvedCycle = drift.at("/resolvedFindings/0");
        assertThat(resolvedCycle.at("/finding/findingType").asText()).isEqualTo("CYCLE");
        assertThat(resolvedCycle.at("/triggeringEdges")).hasSize(1);
        assertThat(resolvedCycle.at("/triggeringEdges/0/source").asText()).isEqualTo("role:staging_ops");
        assertThat(resolvedCycle.at("/triggeringEdges/0/target").asText()).isEqualTo("role:deployer");

        // What-if simulation removes the deployer -> BreakGlass edge: 18 escalation paths are resolved and nothing is persisted.
        String simulateBody = "{\"removedEdgeIds\":[" + breakGlassEdgeId + "]}";
        JsonNode simulation = postJson("/api/snapshots/" + currentId + "/simulate", token, simulateBody, 200);
        assertThat(simulation.at("/baseline/criticalEscalationPaths").asInt()).isEqualTo(65);
        assertThat(simulation.at("/simulated/criticalEscalationPaths").asInt()).isEqualTo(47);
        assertThat(simulation.at("/simulated/totalEdges").asInt()).isEqualTo(67);
        assertThat(simulation.get("resolvedFindings")).hasSize(18);
        assertThat(simulation.get("introducedFindings")).isEmpty();
        assertThat(simulation.get("persistingFindingCount").asInt()).isEqualTo(112);
        assertThat(simulation.get("simulatedFindings")).hasSize(112);
        assertThat(simulation.get("blastRadiusChanges")).hasSize(9);
        assertThat(simulation.at("/blastRadiusChanges/0/deltaCriticalResources").asInt()).isEqualTo(-1);

        JsonNode analysisAfterSimulation = getJson("/api/snapshots/" + currentId + "/analysis", token, 200);
        assertThat(analysisAfterSimulation.at("/summary/criticalEscalationPaths").asInt()).isEqualTo(65);
        assertThat(analysisAfterSimulation.at("/summary/totalEdges").asInt()).isEqualTo(68);

        // Invalid simulation target and missing auth are rejected cleanly.
        postJson("/api/snapshots/" + currentId + "/simulate", token, "{\"removedEdgeIds\":[999999999]}", 400);
        postJson("/api/snapshots/" + currentId + "/simulate", null, "{\"removedEdgeIds\":[]}", 401);

        // Another tenant cannot see or mutate the demo workspace through any endpoint.
        JsonNode other = register("intruder-" + System.nanoTime() + "@example.com", "StrongPass123", "Intruder", "Other Workspace");
        assertThat(other.has("token")).isFalse();
        String otherToken = lastAccessToken;
        getJson("/api/snapshots/" + currentId + "/analysis", otherToken, 404);
        getJson("/api/snapshots/" + currentId + "/graph", otherToken, 404);
        getJson("/api/workspaces/" + workspaceId + "/snapshots", otherToken, 404);
        getJson("/api/workspaces/" + workspaceId + "/drift?base=" + baselineId + "&compare=" + currentId, otherToken, 404);
        postJson("/api/snapshots/" + currentId + "/simulate", otherToken, simulateBody, 404);
        getJson("/api/snapshots/" + currentId + "/analysis", token, 200);
    }

    @Test
    void registrationLoginUploadsAndDemoSeedingWork() throws Exception {
        String email = "Analyst-" + System.nanoTime() + "@Example.com";
        String normalizedEmail = email.toLowerCase();

        JsonNode registered = register(email, "StrongPass123", "Ada Analyst", "Ada's Workspace");
        String token = lastAccessToken;
        assertThat(token).isNotBlank();
        String workspaceId = registered.get("activeWorkspaceId").asText();
        assertThat(registered.at("/user/email").asText()).isEqualTo(normalizedEmail);
        assertThat(registered.at("/workspaces/0/role").asText()).isEqualTo("OWNER");
        JsonNode emptySnapshots = getJson("/api/workspaces/" + workspaceId + "/snapshots", token, 200);
        assertThat(emptySnapshots.get("items")).isEmpty();
        assertThat(emptySnapshots.get("totalItems").asLong()).isZero();
        assertThat(emptySnapshots.get("totalPages").asInt()).isZero();
        assertThat(emptySnapshots.get("hasNext").asBoolean()).isFalse();
        assertThat(emptySnapshots.get("hasPrevious").asBoolean()).isFalse();

        // Duplicate email (case-insensitive) and bad credentials.
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"StrongPass123","displayName":"Copycat","workspaceName":"Dup"}
                                """.formatted(email.toUpperCase())))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("An account with this email already exists."));

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"WrongPassword1"}
                                """.formatted(email)))
                .andExpect(status().isUnauthorized());

        JsonNode loggedIn = postJson("/api/auth/login", null, """
                {"email":"%s","password":"StrongPass123"}
                """.formatted(email), 200);
        assertThat(lastAccessToken).isNotBlank();
        assertThat(lastRefreshToken).isNotBlank();
        assertThat(loggedIn.has("token")).isFalse();
        assertThat(loggedIn.at("/workspaces/0/id").asText()).isEqualTo(workspaceId);

        // Bean validation returns descriptive 400 responses.
        postJson("/api/auth/register", null, """
                {"email":"not-an-email","password":"short","workspaceName":""}
                """, 400);

        // Upload a JSON export; group:ops is auto-created with a warning.
        String policyJson = """
                {
                  "nodes": [
                    {"id":"user:alice","type":"USER","label":"Alice"},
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
        JsonNode jsonIngest = upload(token, workspaceId, "small.json", "application/json", "small json", policyJson, 201);
        assertThat(jsonIngest.at("/snapshot/totalNodes").asInt()).isEqualTo(4);
        assertThat(jsonIngest.at("/snapshot/totalEdges").asInt()).isEqualTo(3);
        assertThat(jsonIngest.at("/snapshot/source").asText()).isEqualTo("upload_json");
        assertThat(jsonIngest.get("warnings")).hasSize(1);
        assertThat(jsonIngest.at("/summary/criticalEscalationPaths").asInt()).isEqualTo(2);
        assertThat(jsonIngest.at("/summary/shadowAdmins").asInt()).isZero();
        String jsonSnapshotId = jsonIngest.at("/snapshot/id").asText();

        JsonNode smallAnalysis = getJson("/api/snapshots/" + jsonSnapshotId + "/analysis", token, 200);
        assertThat(smallAnalysis.get("findings")).hasSize(2);
        assertThat(smallAnalysis.at("/findings/0/findingType").asText()).isEqualTo("ESCALATION_PATH");
        assertThat(smallAnalysis.at("/blastRadius/0/reachableResources").asInt()).isEqualTo(1);

        // Upload a CSV export with inferred node metadata.
        String policyCsv = """
                source,source_type,source_sensitivity,target,target_type,target_sensitivity,edge_type
                user:bob,USER,LOW,role:viewer,ROLE,LOW,ASSUMES
                role:viewer,ROLE,LOW,resource:wiki,RESOURCE,LOW,CAN_READ
                """;
        JsonNode csvIngest = upload(token, workspaceId, "small.csv", "text/csv", "small csv", policyCsv, 201);
        assertThat(csvIngest.at("/snapshot/totalNodes").asInt()).isEqualTo(3);
        assertThat(csvIngest.at("/snapshot/totalEdges").asInt()).isEqualTo(2);
        assertThat(csvIngest.at("/snapshot/source").asText()).isEqualTo("upload_csv");
        assertThat(csvIngest.at("/summary/totalFindings").asInt()).isZero();

        // Upload a text-based PDF containing wrapped JSON.
        byte[] pdfContent = PdfTestDocuments.fromLines(
                "Access export",
                "{",
                "\"nodes\": [",
                "{ \"id\": \"user:carol\", \"type\": \"USER\", \"label\": \"Carol\" },",
                "{ \"id\": \"role:reader\", \"type\": \"ROLE\", \"label\": \"Reader\", \"sensitivity\": \"HIGH\" },",
                "{ \"id\": \"resource:reports\", \"type\": \"RESOURCE\", \"label\": \"Reports\", \"sensitivity\": \"CRITICAL\" }",
                "],",
                "\"edges\": [",
                "{ \"source\": \"user:carol\", \"target\": \"role:reader\", \"type\": \"ASSUMES\" },",
                "{ \"source\": \"role:reader\", \"target\": \"resource:reports\", \"type\": \"CAN_READ\" }",
                "]",
                "}"
        );
        JsonNode pdfIngest = upload(token, workspaceId, "small.pdf", "application/pdf", "small pdf", pdfContent, 201);
        assertThat(pdfIngest.at("/snapshot/totalNodes").asInt()).isEqualTo(3);
        assertThat(pdfIngest.at("/snapshot/totalEdges").asInt()).isEqualTo(2);
        assertThat(pdfIngest.at("/snapshot/source").asText()).isEqualTo("upload_pdf");
        assertThat(pdfIngest.get("warnings")).isEmpty();

        // Invalid uploads fail with 400 and an explanatory message.
        upload(token, workspaceId, "broken.json", "application/json", "broken", "{ definitely not json", 400);
        upload(token, workspaceId, "notes.txt", "text/plain", "notes", "hello", 400);
        upload(token, workspaceId, "broken.pdf", "application/pdf", "broken pdf", "not a pdf", 400);
        upload(token, workspaceId, "small.json", "application/json", "   ", policyJson, 400);
        mockMvc.perform(multipart(HttpMethod.POST, "/api/workspaces/{workspaceId}/snapshots", workspaceId)
                        .param("label", "no file")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest());

        // Seeding the demo dataset into an existing workspace adds two more snapshots.
        JsonNode seeded = postJson("/api/workspaces/" + workspaceId + "/snapshots/demo", token, null, 201);
        assertThat(seeded.get("snapshots")).hasSize(2);
        assertThat(seeded.at("/snapshots/0/totalEdges").asInt()).isEqualTo(68);
        assertThat(seeded.at("/snapshots/1/totalEdges").asInt()).isEqualTo(66);
        JsonNode allSnapshots = getJson("/api/workspaces/" + workspaceId + "/snapshots", token, 200);
        assertThat(allSnapshots.get("items")).hasSize(5);
        assertThat(allSnapshots.get("totalItems").asLong()).isEqualTo(5);

        // Pagination slices the same newest-first ordering and validates page/size.
        JsonNode firstPage = getJson(
                "/api/workspaces/" + workspaceId + "/snapshots?page=0&size=2", token, 200);
        assertThat(firstPage.get("items")).hasSize(2);
        assertThat(firstPage.get("page").asInt()).isZero();
        assertThat(firstPage.get("size").asInt()).isEqualTo(2);
        assertThat(firstPage.get("totalItems").asLong()).isEqualTo(5);
        assertThat(firstPage.get("totalPages").asInt()).isEqualTo(3);
        assertThat(firstPage.get("hasNext").asBoolean()).isTrue();
        assertThat(firstPage.get("hasPrevious").asBoolean()).isFalse();
        assertThat(firstPage.at("/items/0/id").asText()).isEqualTo(allSnapshots.at("/items/0/id").asText());
        JsonNode secondPage = getJson(
                "/api/workspaces/" + workspaceId + "/snapshots?page=1&size=2", token, 200);
        assertThat(secondPage.get("items")).hasSize(2);
        assertThat(secondPage.get("page").asInt()).isEqualTo(1);
        assertThat(secondPage.get("hasNext").asBoolean()).isTrue();
        assertThat(secondPage.get("hasPrevious").asBoolean()).isTrue();
        assertThat(secondPage.at("/items/0/id").asText()).isEqualTo(allSnapshots.at("/items/2/id").asText());
        getJson("/api/workspaces/" + workspaceId + "/snapshots?page=-1", token, 400);
        getJson("/api/workspaces/" + workspaceId + "/snapshots?size=0", token, 400);
        getJson("/api/workspaces/" + workspaceId + "/snapshots?size=201", token, 400);
        getJson("/api/workspaces/" + workspaceId + "/snapshots?size=abc", token, 400);

        // Drift requires snapshots that belong to the requested workspace.
        postJson("/api/auth/demo", null, null, 200);
        String demoToken = lastAccessToken;
        getJson("/api/workspaces/" + workspaceId + "/drift?base=" + jsonSnapshotId + "&compare=" + jsonSnapshotId, demoToken, 404);
        getJson("/api/workspaces/" + workspaceId + "/drift?base=" + jsonSnapshotId + "&compare=" + jsonSnapshotId, token, 200);
    }

    private JsonNode register(String email, String password, String displayName, String workspaceName) throws Exception {
        String body = objectMapper.writeValueAsString(java.util.Map.of(
                "email", email,
                "password", password,
                "displayName", displayName,
                "workspaceName", workspaceName
        ));
        return postJson("/api/auth/register", null, body, 201);
    }

    private JsonNode upload(String token, String workspaceId, String filename, String contentType, String label,
                            String content, int expectedStatus) throws Exception {
        return upload(token, workspaceId, filename, contentType, label,
                content.getBytes(StandardCharsets.UTF_8), expectedStatus);
    }

    private JsonNode upload(String token, String workspaceId, String filename, String contentType, String label,
                            byte[] content, int expectedStatus) throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", filename, contentType, content);
        MockHttpServletRequestBuilder request = multipart(HttpMethod.POST, "/api/workspaces/{workspaceId}/snapshots", workspaceId)
                .file(file)
                .param("label", label);
        if (token != null) {
            request.cookie(new Cookie("rbac_access", token));
        }
        MvcResult result = mockMvc.perform(request)
                .andExpect(status().is(expectedStatus))
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private JsonNode getJson(String url, String token, int expectedStatus) throws Exception {
        MockHttpServletRequestBuilder request = get(url);
        if (token != null) {
            request.cookie(new Cookie("rbac_access", token));
        }
        MvcResult result = mockMvc.perform(request)
                .andExpect(status().is(expectedStatus))
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private JsonNode postJson(String url, String token, String body, int expectedStatus) throws Exception {
        MockHttpServletRequestBuilder request = post(url).contentType(MediaType.APPLICATION_JSON);
        if (token != null) {
            request.cookie(new Cookie("rbac_access", token));
        }
        if (body != null) {
            request.content(body);
        }
        MvcResult result = mockMvc.perform(request)
                .andExpect(status().is(expectedStatus))
                .andReturn();
        captureSessionCookies(result);
        String content = result.getResponse().getContentAsString();
        return content.isBlank() ? objectMapper.nullNode() : objectMapper.readTree(content);
    }

    private void captureSessionCookies(MvcResult result) {
        for (String header : result.getResponse().getHeaders("Set-Cookie")) {
            if (header.startsWith("rbac_access=")) {
                lastAccessToken = cookieValue(header);
            } else if (header.startsWith("rbac_refresh=")) {
                lastRefreshToken = cookieValue(header);
            }
        }
    }

    private String cookieValue(String setCookieHeader) {
        int start = setCookieHeader.indexOf('=') + 1;
        int end = setCookieHeader.indexOf(';');
        return end > start ? setCookieHeader.substring(start, end) : setCookieHeader.substring(start);
    }

    private JsonNode findEdge(JsonNode graph, String source, String target) {
        for (JsonNode edge : graph.get("edges")) {
            if (edge.get("source").asText().equals(source) && edge.get("target").asText().equals(target)) {
                return edge;
            }
        }
        throw new AssertionError("Edge not found: " + source + " -> " + target);
    }
}
