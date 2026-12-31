package com.rbacauditor.web;

import com.rbacauditor.workspace.domain.Workspace;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.rbacauditor.connector.domain.ConnectorConfig;
import com.rbacauditor.connector.service.ConnectorSyncScheduler;
import com.rbacauditor.connector.provider.IamClientFactory;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import software.amazon.awssdk.awscore.exception.AwsErrorDetails;
import software.amazon.awssdk.services.iam.IamClient;
import software.amazon.awssdk.services.iam.model.AttachedPolicy;
import software.amazon.awssdk.services.iam.model.GetPolicyRequest;
import software.amazon.awssdk.services.iam.model.GetPolicyResponse;
import software.amazon.awssdk.services.iam.model.GetPolicyVersionRequest;
import software.amazon.awssdk.services.iam.model.GetPolicyVersionResponse;
import software.amazon.awssdk.services.iam.model.Group;
import software.amazon.awssdk.services.iam.model.IamException;
import software.amazon.awssdk.services.iam.model.ListAttachedGroupPoliciesRequest;
import software.amazon.awssdk.services.iam.model.ListAttachedGroupPoliciesResponse;
import software.amazon.awssdk.services.iam.model.ListGroupsForUserRequest;
import software.amazon.awssdk.services.iam.model.ListGroupsForUserResponse;
import software.amazon.awssdk.services.iam.model.ListGroupsRequest;
import software.amazon.awssdk.services.iam.model.ListGroupsResponse;
import software.amazon.awssdk.services.iam.model.ListRolesRequest;
import software.amazon.awssdk.services.iam.model.ListRolesResponse;
import software.amazon.awssdk.services.iam.model.ListUsersRequest;
import software.amazon.awssdk.services.iam.model.ListUsersResponse;
import software.amazon.awssdk.services.iam.model.Policy;
import software.amazon.awssdk.services.iam.model.PolicyVersion;
import software.amazon.awssdk.services.iam.model.User;

import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Exercises the scheduled connector sync end to end: baseline pull, a provider change that
 * introduces a new CRITICAL finding, drift comparison, audit entries, log output, and
 * failure isolation across workspaces. The scheduled task's initial delay is set to one
 * hour so the job only runs when the test invokes it directly.
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:rbac_scheduler_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1",
        "app.scheduler.enabled=true",
        "app.scheduler.connector-sync-initial-delay=1h",
        "app.scheduler.connector-sync-interval=1h"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
@ExtendWith(OutputCaptureExtension.class)
class ConnectorSchedulerIntegrationTest {

    private static final String ADMIN_ARN = "arn:aws:iam::aws:policy/AdministratorAccess";
    private static final String REGION_SCHEDULED = "us-east-1";
    private static final String REGION_FAILING = "us-west-2";
    private static final String REGION_MANUAL = "eu-west-1";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ConnectorSyncScheduler scheduler;

    @MockitoBean
    private IamClientFactory iamClientFactory;

    @Test
    void scheduledSyncDetectsDriftLogsCriticalFindingsIsolatesFailuresAndAudits(CapturedOutput output) throws Exception {
        Session ownerA = register("Scheduler-A-" + System.nanoTime() + "@Example.com", "Scheduled Workspace");
        Session ownerB = register("Scheduler-B-" + System.nanoTime() + "@Example.com", "Failing Workspace");
        Session ownerC = register("Scheduler-C-" + System.nanoTime() + "@Example.com", "Manual Workspace");

        IamClient scheduledClient = mock(IamClient.class);
        stubScriptedAwsChange(scheduledClient);
        IamClient failingClient = mock(IamClient.class);
        when(failingClient.listUsers(any(ListUsersRequest.class))).thenThrow(IamException.builder()
                .statusCode(403)
                .awsErrorDetails(AwsErrorDetails.builder()
                        .errorCode("AccessDenied")
                        .errorMessage("denied")
                        .build())
                .build());
        IamClient manualClient = mock(IamClient.class);
        stubScriptedAwsChange(manualClient);

        Map<String, IamClient> clientsByRegion = new HashMap<>();
        clientsByRegion.put(REGION_SCHEDULED, scheduledClient);
        clientsByRegion.put(REGION_FAILING, failingClient);
        clientsByRegion.put(REGION_MANUAL, manualClient);
        when(iamClientFactory.create(any(ConnectorConfig.class))).thenAnswer(invocation -> {
            ConnectorConfig config = invocation.getArgument(0);
            Object region = config.settings().get("region");
            return clientsByRegion.get(region == null ? null : region.toString());
        });

        // Create the failing connector first so the scheduler must skip past a failure to
        // reach the healthy connector created afterwards.
        String failingId = createConnector(ownerB, "Broken AWS", REGION_FAILING);
        String scheduledId = createConnector(ownerA, "Good AWS", REGION_SCHEDULED);

        // A first manual pull establishes the baseline snapshot and has no drift yet.
        JsonNode baseline = postJson("/api/connectors/" + scheduledId + "/sync", ownerA.token(), null, 200);
        String baselineSnapshotId = baseline.at("/snapshot/id").asText();
        assertThat(baseline.at("/summary/totalFindings").asInt()).isZero();
        assertThat(baseline.get("drift").isNull()).isTrue();

        // The scheduled run pulls both connectors. The broken one fails without blocking the
        // healthy one, which now adds an admin group grant and produces new CRITICAL findings.
        scheduler.syncAllConnectors();

        JsonNode scheduledSnapshots = getJson(
                "/api/workspaces/" + ownerA.workspaceId() + "/snapshots", ownerA.token(), 200);
        assertThat(scheduledSnapshots.get("items")).hasSize(2);
        String newSnapshotId = scheduledSnapshots.at("/items/0/id").asText();
        assertThat(newSnapshotId).isNotEqualTo(baselineSnapshotId);
        JsonNode scheduledConnector = getJson(
                "/api/connectors?workspaceId=" + ownerA.workspaceId(), ownerA.token(), 200).at("/items/0");
        assertThat(scheduledConnector.get("lastSnapshotId").asText()).isEqualTo(newSnapshotId);
        assertThat(scheduledConnector.get("lastSyncedAt").isNull()).isFalse();

        // New CRITICAL findings are logged at WARN with connector and snapshot context.
        assertThat(output.getOut())
                .contains("New CRITICAL finding after scheduled sync of connector 'Good AWS'")
                .contains("workspace " + ownerA.workspaceId())
                .contains("snapshot " + newSnapshotId);

        // Structured JSON logs carry the scheduled connector's workspaceId as a top-level field,
        // without a requestId, and clear workspaceId before the scheduler summary line.
        JsonNode scheduledCriticalLog = findLog(output, "New CRITICAL finding after scheduled sync of connector 'Good AWS'");
        assertThat(scheduledCriticalLog.get("workspaceId").asText()).isEqualTo(ownerA.workspaceId());
        assertThat(scheduledCriticalLog.has("requestId")).isFalse();
        JsonNode scheduledFailureLog = findLog(output, "Scheduled connector sync failed for connector 'Broken AWS'");
        assertThat(scheduledFailureLog.get("workspaceId").asText()).isEqualTo(ownerB.workspaceId());
        JsonNode schedulerSummaryLog = findLog(output, "Scheduled connector sync finished");
        assertThat(schedulerSummaryLog.has("workspaceId")).isFalse();
        assertThat(schedulerSummaryLog.has("requestId")).isFalse();

        // The healthy workspace records the scheduled sync and a drift.critical_findings entry.
        JsonNode auditA = getJson(
                "/api/workspaces/" + ownerA.workspaceId() + "/audit-logs", ownerA.token(), 200);
        JsonNode scheduledSyncEntry = findAudit(auditA, "connector.synced");
        assertThat(scheduledSyncEntry.get("actorLabel").asText()).isEqualTo("system");
        assertThat(scheduledSyncEntry.get("actorUserId").isNull()).isTrue();
        assertThat(scheduledSyncEntry.get("entityId").asText()).isEqualTo(scheduledId);
        assertThat(scheduledSyncEntry.at("/metadata/trigger").asText()).isEqualTo("scheduled");
        assertThat(scheduledSyncEntry.at("/metadata/previousSnapshotId").asText()).isEqualTo(baselineSnapshotId);
        assertThat(scheduledSyncEntry.at("/metadata/snapshotId").asText()).isEqualTo(newSnapshotId);
        assertThat(scheduledSyncEntry.at("/metadata/newCriticalFindingCount").asInt()).isGreaterThan(0);

        JsonNode criticalEntry = findAudit(auditA, "drift.critical_findings");
        assertThat(criticalEntry.get("actorLabel").asText()).isEqualTo("system");
        assertThat(criticalEntry.get("actorUserId").isNull()).isTrue();
        assertThat(criticalEntry.get("entityType").asText()).isEqualTo("snapshot");
        assertThat(criticalEntry.get("entityId").asText()).isEqualTo(newSnapshotId);
        assertThat(criticalEntry.at("/metadata/trigger").asText()).isEqualTo("scheduled");
        assertThat(criticalEntry.at("/metadata/connectorId").asText()).isEqualTo(scheduledId);
        assertThat(criticalEntry.at("/metadata/connectorName").asText()).isEqualTo("Good AWS");
        assertThat(criticalEntry.at("/metadata/previousSnapshotId").asText()).isEqualTo(baselineSnapshotId);
        assertThat(criticalEntry.at("/metadata/count").asInt()).isGreaterThan(0);
        assertThat(criticalEntry.at("/metadata/recordedFindings").asInt())
                .isEqualTo(criticalEntry.at("/metadata/count").asInt());
        assertThat(criticalEntry.at("/metadata/findings/0/key").asText()).isNotBlank();
        assertThat(criticalEntry.at("/metadata/findings/0/title").asText()).isNotBlank();
        assertThat(criticalEntry.at("/metadata/findings/0/sourceExternalId").asText()).isEqualTo("user:alice");

        // The later workspaces in this test have not been touched by the scheduled run yet.
        JsonNode auditB = getJson(
                "/api/workspaces/" + ownerB.workspaceId() + "/audit-logs", ownerB.token(), 200);
        JsonNode failedEntry = findAudit(auditB, "connector.sync_failed");
        assertThat(failedEntry.get("actorLabel").asText()).isEqualTo("system");
        assertThat(failedEntry.get("entityId").asText()).isEqualTo(failingId);
        assertThat(failedEntry.at("/metadata/trigger").asText()).isEqualTo("scheduled");
        assertThat(failedEntry.at("/metadata/error").asText()).contains("AccessDenied");
        assertThat(getJson("/api/workspaces/" + ownerB.workspaceId() + "/snapshots", ownerB.token(), 200)
                .get("items")).isEmpty();
        JsonNode failedConnector = getJson(
                "/api/connectors?workspaceId=" + ownerB.workspaceId(), ownerB.token(), 200).at("/items/0");
        assertThat(failedConnector.get("lastSnapshotId").isNull()).isTrue();

        // Manual pulls use the same drift + CRITICAL audit pipeline and attribute the actor.
        String manualId = createConnector(ownerC, "Manual AWS", REGION_MANUAL);
        JsonNode manualBaseline = postJson("/api/connectors/" + manualId + "/sync", ownerC.token(), null, 200);
        assertThat(manualBaseline.get("drift").isNull()).isTrue();
        String manualBaselineId = manualBaseline.at("/snapshot/id").asText();
        JsonNode manualChanged = postJson("/api/connectors/" + manualId + "/sync", ownerC.token(), null, 200);
        String manualNewSnapshotId = manualChanged.at("/snapshot/id").asText();
        JsonNode manualCriticalLog = findLog(output, "New CRITICAL finding after manual sync of connector 'Manual AWS'");
        assertThat(manualCriticalLog.get("workspaceId").asText()).isEqualTo(ownerC.workspaceId());
        assertThat(manualCriticalLog.path("requestId").asText()).isNotBlank();
        assertThat(manualChanged.at("/drift/newFindingCount").asInt()).isGreaterThan(0);
        assertThat(manualChanged.at("/drift/newCriticalEscalationPathCount").asInt()).isGreaterThan(0);
        assertThat(manualChanged.at("/drift/newCriticalFindingCount").asInt()).isGreaterThan(0);
        assertThat(manualChanged.at("/drift/addedEdgeCount").asInt()).isEqualTo(3);

        JsonNode auditC = getJson(
                "/api/workspaces/" + ownerC.workspaceId() + "/audit-logs", ownerC.token(), 200);
        JsonNode manualCritical = findAudit(auditC, "drift.critical_findings");
        assertThat(manualCritical.get("actorLabel").asText()).isEqualTo(ownerC.email());
        assertThat(manualCritical.get("actorUserId").asText()).isNotBlank();
        assertThat(manualCritical.at("/metadata/trigger").asText()).isEqualTo("manual");
        assertThat(manualCritical.at("/metadata/connectorId").asText()).isEqualTo(manualId);
        assertThat(manualCritical.at("/metadata/previousSnapshotId").asText()).isEqualTo(manualBaselineId);
        assertThat(manualCritical.get("entityId").asText()).isEqualTo(manualNewSnapshotId);
    }

    @Test
    void auditLogEndpointRequiresMembershipValidatesLimitAndCapturesSnapshotActions() throws Exception {
        Session owner = register("Audit-Owner-" + System.nanoTime() + "@Example.com", "Audit Workspace");
        Session other = register("Audit-Other-" + System.nanoTime() + "@Example.com", "Other Audit Workspace");

        String policyJson = """
                {
                  "nodes": [
                    {"id":"user:alice","type":"USER","label":"Alice"},
                    {"id":"role:admin","type":"ROLE","label":"Admin","sensitivity":"CRITICAL"},
                    {"id":"resource:prod_db","type":"RESOURCE","label":"Prod DB","sensitivity":"CRITICAL"}
                  ],
                  "edges": [
                    {"source":"user:alice","target":"role:admin","type":"ASSUMES"},
                    {"source":"role:admin","target":"resource:prod_db","type":"CAN_ADMIN"}
                  ]
                }
                """;
        MockMultipartFile file = new MockMultipartFile(
                "file", "small.json", MediaType.APPLICATION_JSON_VALUE, policyJson.getBytes(StandardCharsets.UTF_8));
        mockMvc.perform(multipart(HttpMethod.POST, "/api/workspaces/{workspaceId}/snapshots", owner.workspaceId())
                        .file(file)
                        .param("label", "audit upload")
                        .cookie(new Cookie("rbac_access", owner.token())))
                .andExpect(status().isCreated());
        postJson("/api/workspaces/" + owner.workspaceId() + "/snapshots/demo", owner.token(), null, 201);

        // Unauthenticated and cross-tenant requests never reveal workspace activity.
        mockMvc.perform(get("/api/workspaces/{workspaceId}/audit-logs", owner.workspaceId()))
                .andExpect(status().isUnauthorized());
        getJson("/api/workspaces/" + owner.workspaceId() + "/audit-logs", other.token(), 404);
        getJson("/api/workspaces/" + java.util.UUID.randomUUID() + "/audit-logs", owner.token(), 404);

        JsonNode logs = getJson(
                "/api/workspaces/" + owner.workspaceId() + "/audit-logs", owner.token(), 200);
        assertThat(logs.get("page").asInt()).isZero();
        assertThat(logs.get("size").asInt()).isEqualTo(50);
        assertThat(logs.get("totalItems").asLong()).isGreaterThan(0);
        List<String> actions = new java.util.ArrayList<>();
        for (JsonNode entry : logs.get("items")) {
            actions.add(entry.get("action").asText());
        }
        assertThat(actions).contains(
                "workspace.created", "snapshot.ingested", "snapshot.demo_loaded");
        JsonNode created = findAudit(logs, "workspace.created");
        assertThat(created.get("actorLabel").asText()).isEqualTo(owner.email());
        assertThat(created.at("/metadata/name").asText()).isEqualTo("Audit Workspace");
        JsonNode ingested = findAudit(logs, "snapshot.ingested");
        assertThat(ingested.get("entityType").asText()).isEqualTo("snapshot");
        assertThat(ingested.get("entityId").asText()).isNotBlank();
        assertThat(ingested.at("/metadata/label").asText()).isEqualTo("audit upload");
        assertThat(ingested.at("/metadata/source").asText()).isEqualTo("upload_json");
        assertThat(ingested.at("/metadata/totalFindings").asInt()).isPositive();
        assertThat(ingested.at("/metadata/fileName").asText()).isEqualTo("small.json");
        JsonNode demoLoaded = findAudit(logs, "snapshot.demo_loaded");
        assertThat(demoLoaded.at("/metadata/snapshotIds").size()).isEqualTo(2);
        assertThat(demoLoaded.at("/metadata/labels").size()).isEqualTo(2);

        // Limits are validated and applied; page/size is the primary API and limit stays as an alias.
        getJson("/api/workspaces/" + owner.workspaceId() + "/audit-logs?limit=0", owner.token(), 400);
        getJson("/api/workspaces/" + owner.workspaceId() + "/audit-logs?limit=201", owner.token(), 400);
        getJson("/api/workspaces/" + owner.workspaceId() + "/audit-logs?limit=abc", owner.token(), 400);
        JsonNode legacyLimited = getJson(
                "/api/workspaces/" + owner.workspaceId() + "/audit-logs?limit=1", owner.token(), 200);
        assertThat(legacyLimited.get("items")).hasSize(1);
        assertThat(legacyLimited.get("size").asInt()).isEqualTo(1);
        assertThat(legacyLimited.get("totalItems").asLong()).isEqualTo(logs.get("totalItems").asLong());
        assertThat(legacyLimited.get("hasNext").asBoolean())
                .isEqualTo(legacyLimited.get("totalPages").asInt() > 1);
        JsonNode firstAuditPage = getJson(
                "/api/workspaces/" + owner.workspaceId() + "/audit-logs?page=0&size=2", owner.token(), 200);
        assertThat(firstAuditPage.get("items")).hasSize(2);
        assertThat(firstAuditPage.get("page").asInt()).isZero();
        assertThat(firstAuditPage.get("size").asInt()).isEqualTo(2);
        assertThat(firstAuditPage.get("totalPages").asInt())
                .isEqualTo((int) Math.ceil(logs.get("totalItems").asLong() / 2.0));
        assertThat(firstAuditPage.get("hasNext").asBoolean()).isTrue();
        assertThat(firstAuditPage.get("hasPrevious").asBoolean()).isFalse();
        JsonNode secondAuditPage = getJson(
                "/api/workspaces/" + owner.workspaceId() + "/audit-logs?page=1&size=2", owner.token(), 200);
        assertThat(secondAuditPage.get("items")).hasSize(logs.get("items").size() - 2);
        assertThat(secondAuditPage.get("page").asInt()).isEqualTo(1);
        assertThat(secondAuditPage.get("hasNext").asBoolean()).isFalse();
        assertThat(secondAuditPage.get("hasPrevious").asBoolean()).isTrue();
        assertThat(secondAuditPage.at("/items/0/id").asText())
                .isEqualTo(logs.at("/items/2/id").asText());
        getJson("/api/workspaces/" + owner.workspaceId() + "/audit-logs?page=-1", owner.token(), 400);
        getJson("/api/workspaces/" + owner.workspaceId() + "/audit-logs?size=0", owner.token(), 400);
        getJson("/api/workspaces/" + owner.workspaceId() + "/audit-logs?size=201", owner.token(), 400);
    }

    private void stubScriptedAwsChange(IamClient client) {
        when(client.listUsers(any(ListUsersRequest.class))).thenReturn(ListUsersResponse.builder()
                .users(User.builder().userName("alice")
                        .arn("arn:aws:iam::123456789012:user/alice").build())
                .isTruncated(false)
                .build());
        when(client.listGroups(any(ListGroupsRequest.class))).thenReturn(
                ListGroupsResponse.builder()
                        .groups(List.of())
                        .isTruncated(false)
                        .build(),
                ListGroupsResponse.builder()
                        .groups(Group.builder().groupName("admins").build())
                        .isTruncated(false)
                        .build());
        when(client.listRoles(any(ListRolesRequest.class))).thenReturn(ListRolesResponse.builder()
                .roles(List.of())
                .isTruncated(false)
                .build());
        when(client.listGroupsForUser(any(ListGroupsForUserRequest.class))).thenReturn(
                ListGroupsForUserResponse.builder()
                        .groups(List.of())
                        .isTruncated(false)
                        .build(),
                ListGroupsForUserResponse.builder()
                        .groups(Group.builder().groupName("admins").build())
                        .isTruncated(false)
                        .build());
        when(client.listAttachedGroupPolicies(any(ListAttachedGroupPoliciesRequest.class)))
                .thenReturn(ListAttachedGroupPoliciesResponse.builder()
                        .attachedPolicies(AttachedPolicy.builder()
                                .policyArn(ADMIN_ARN)
                                .policyName("AdministratorAccess")
                                .build())
                        .isTruncated(false)
                        .build());
        when(client.getPolicy(any(GetPolicyRequest.class))).thenReturn(GetPolicyResponse.builder()
                .policy(Policy.builder().defaultVersionId("v1").build())
                .build());
        when(client.getPolicyVersion(any(GetPolicyVersionRequest.class))).thenReturn(GetPolicyVersionResponse.builder()
                .policyVersion(PolicyVersion.builder()
                        .document("{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"*\",\"Resource\":\"*\"}]}")
                        .build())
                .build());
    }

    private String createConnector(Session session, String name, String region) throws Exception {
        JsonNode created = postJson("/api/connectors", session.token(), body(Map.of(
                "workspaceId", session.workspaceId(),
                "name", name,
                "type", "AWS_IAM",
                "config", Map.of(
                        "region", region,
                        "accessKeyId", "AKIAEXAMPLE123",
                        "secretAccessKey", "super-secret-value"))), 201);
        return created.get("id").asText();
    }

    private JsonNode findLog(CapturedOutput output, String messageFragment) throws Exception {
        for (String line : output.getOut().split("\\R")) {
            if (!line.startsWith("{")) {
                continue;
            }
            JsonNode node = objectMapper.readTree(line);
            if (node.path("message").asText("").contains(messageFragment)) {
                return node;
            }
        }
        throw new AssertionError("No structured log line containing '" + messageFragment + "'");
    }

    private JsonNode findAudit(JsonNode entries, String action) {
        for (JsonNode entry : entries.get("items")) {
            if (action.equals(entry.get("action").asText())) {
                return entry;
            }
        }
        throw new AssertionError("No audit entry with action " + action + " in " + entries);
    }

    private Session register(String email, String workspaceName) throws Exception {
        String requestBody = objectMapper.writeValueAsString(Map.of(
                "email", email,
                "password", "StrongPass123",
                "displayName", "Scheduler Tester",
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
        return new Session(token, response.get("activeWorkspaceId").asText(), email.toLowerCase());
    }

    private String body(Map<String, Object> payload) throws Exception {
        return objectMapper.writeValueAsString(payload);
    }

    private JsonNode getJson(String url, String token, int expectedStatus) throws Exception {
        MockHttpServletRequestBuilder request = get(url).cookie(new Cookie("rbac_access", token));
        MvcResult result = mockMvc.perform(request)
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

    private record Session(String token, String workspaceId, String email) {
    }
}
