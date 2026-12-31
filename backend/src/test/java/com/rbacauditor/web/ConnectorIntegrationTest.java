package com.rbacauditor.web;

import com.rbacauditor.connector.domain.Connector;
import com.rbacauditor.workspace.domain.Workspace;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.rbacauditor.connector.provider.IamClientFactory;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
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
import software.amazon.awssdk.services.iam.model.ListGroupsForUserRequest;
import software.amazon.awssdk.services.iam.model.ListGroupsRequest;
import software.amazon.awssdk.services.iam.model.ListRolesRequest;
import software.amazon.awssdk.services.iam.model.ListAttachedGroupPoliciesResponse;
import software.amazon.awssdk.services.iam.model.ListGroupsForUserResponse;
import software.amazon.awssdk.services.iam.model.ListGroupsResponse;
import software.amazon.awssdk.services.iam.model.ListRolesResponse;
import software.amazon.awssdk.services.iam.model.ListUsersRequest;
import software.amazon.awssdk.services.iam.model.ListUsersResponse;
import software.amazon.awssdk.services.iam.model.Policy;
import software.amazon.awssdk.services.iam.model.PolicyVersion;
import software.amazon.awssdk.services.iam.model.User;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties =
        "spring.datasource.url=jdbc:h2:mem:rbac_connector_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1")
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ConnectorIntegrationTest {

    private static final String ADMIN_ARN = "arn:aws:iam::aws:policy/AdministratorAccess";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @MockitoBean
    private IamClientFactory iamClientFactory;

    @Test
    void connectorLifecycleEncryptsSecretsSyncsSnapshotsAndEnforcesTenantIsolation() throws Exception {
        Session owner = register("Connector-Owner-" + System.nanoTime() + "@Example.com", "Owner Workspace");
        Session other = register("Connector-Other-" + System.nanoTime() + "@Example.com", "Other Workspace");

        // Unauthenticated requests are rejected.
        mockMvc.perform(get("/api/connectors").param("workspaceId", owner.workspaceId()))
                .andExpect(status().isUnauthorized());

        // Validation failures.
        postJson("/api/connectors", owner.token(), body(Map.of(
                "workspaceId", owner.workspaceId(),
                "name", "Missing secrets",
                "type", "AWS_IAM",
                "config", Map.of("region", "us-east-1", "accessKeyId", "AKIAEXAMPLE123"))), 400);
        postJson("/api/connectors", owner.token(), body(Map.of(
                "workspaceId", owner.workspaceId(),
                "name", "Unknown type",
                "type", "LDAP",
                "config", Map.of())), 400);
        postJson("/api/connectors", owner.token(), body(Map.of(
                "workspaceId", owner.workspaceId(),
                "name", "Unknown setting",
                "type", "AWS_IAM",
                "config", Map.of("region", "us-east-1", "accessKeyId", "AKIAEXAMPLE123",
                        "secretAccessKey", "super-secret-value", "extra", "nope"))), 400);
        postJson("/api/connectors", owner.token(), body(Map.of(
                "workspaceId", owner.workspaceId(),
                "name", "Non-string setting",
                "type", "AWS_IAM",
                "config", Map.of("region", 123))), 400);
        postJson("/api/connectors", owner.token(), body(Map.of(
                "workspaceId", owner.workspaceId(),
                "name", " ",
                "type", "AWS_IAM",
                "config", Map.of("region", "us-east-1", "accessKeyId", "AKIAEXAMPLE123",
                        "secretAccessKey", "super-secret-value"))), 400);
        // Creating a connector in another tenant's workspace is indistinguishable from a missing workspace.
        postJson("/api/connectors", owner.token(), body(Map.of(
                "workspaceId", other.workspaceId(),
                "name", "Cross tenant",
                "type", "AWS_IAM",
                "config", Map.of("region", "us-east-1", "accessKeyId", "AKIAEXAMPLE123",
                        "secretAccessKey", "super-secret-value"))), 404);

        Map<String, Object> validConfig = Map.of(
                "region", "us-east-1",
                "accessKeyId", "AKIAEXAMPLE123",
                "secretAccessKey", "super-secret-value");
        JsonNode created = postJson("/api/connectors", owner.token(), body(Map.of(
                "workspaceId", owner.workspaceId(),
                "name", "Production AWS",
                "type", "AWS_IAM",
                "config", validConfig)), 201);
        String connectorId = created.get("id").asText();
        assertThat(created.get("workspaceId").asText()).isEqualTo(owner.workspaceId());
        assertThat(created.get("name").asText()).isEqualTo("Production AWS");
        assertThat(created.get("type").asText()).isEqualTo("AWS_IAM");
        assertThat(created.get("summary").size()).isEqualTo(1);
        assertThat(created.at("/summary/region").asText()).isEqualTo("us-east-1");
        assertThat(created.has("config")).isFalse();
        assertThat(created.has("configCiphertext")).isFalse();
        assertThat(created.get("lastSyncedAt").isNull()).isTrue();
        assertThat(created.get("lastSnapshotId").isNull()).isTrue();
        assertThat(created.toString()).doesNotContain("super-secret-value").doesNotContain("AKIAEXAMPLE123");

        // Credentials are encrypted at rest with a random IV.
        String ciphertext = jdbcTemplate.queryForObject(
                "select config_ciphertext from connector_configs where id = ?",
                String.class, UUID.fromString(connectorId));
        assertThat(ciphertext).startsWith("v1:").doesNotContain("super-secret-value").doesNotContain("AKIAEXAMPLE123");

        // Duplicate names are rejected case-insensitively within a workspace.
        postJson("/api/connectors", owner.token(), body(Map.of(
                "workspaceId", owner.workspaceId(),
                "name", "production aws",
                "type", "AWS_IAM",
                "config", validConfig)), 409);

        // The same name is allowed in a different workspace.
        JsonNode otherCreated = postJson("/api/connectors", other.token(), body(Map.of(
                "workspaceId", other.workspaceId(),
                "name", "Production AWS",
                "type", "AWS_IAM",
                "config", validConfig)), 201);
        assertThat(otherCreated.get("workspaceId").asText()).isEqualTo(other.workspaceId());

        // Listings are scoped to the requested workspace.
        JsonNode ownerList = getJson("/api/connectors?workspaceId=" + owner.workspaceId(), owner.token(), 200);
        assertThat(ownerList.get("items")).hasSize(1);
        assertThat(ownerList.get("page").asInt()).isZero();
        assertThat(ownerList.get("size").asInt()).isEqualTo(50);
        assertThat(ownerList.get("totalItems").asLong()).isEqualTo(1);
        assertThat(ownerList.get("totalPages").asInt()).isEqualTo(1);
        assertThat(ownerList.get("hasNext").asBoolean()).isFalse();
        assertThat(ownerList.get("hasPrevious").asBoolean()).isFalse();
        assertThat(ownerList.at("/items/0/id").asText()).isEqualTo(connectorId);
        assertThat(ownerList.at("/items/0/summary/region").asText()).isEqualTo("us-east-1");
        getJson("/api/connectors?workspaceId=" + owner.workspaceId() + "&page=-1", owner.token(), 400);
        getJson("/api/connectors?workspaceId=" + owner.workspaceId() + "&size=0", owner.token(), 400);
        getJson("/api/connectors?workspaceId=" + owner.workspaceId() + "&size=201", owner.token(), 400);
        JsonNode otherList = getJson("/api/connectors?workspaceId=" + other.workspaceId(), other.token(), 200);
        assertThat(otherList.get("items")).hasSize(1);
        assertThat(otherList.at("/items/0/id").asText()).isEqualTo(otherCreated.get("id").asText());
        getJson("/api/connectors?workspaceId=" + owner.workspaceId(), other.token(), 404);
        getJson("/api/connectors?workspaceId=" + other.workspaceId(), owner.token(), 404);

        IamClient iamClient = mock(IamClient.class);
        stubAwsGraph(iamClient);
        when(iamClientFactory.create(any())).thenReturn(iamClient);

        JsonNode synced = postJson("/api/connectors/" + connectorId + "/sync", owner.token(), null, 200);
        String snapshotId = synced.at("/snapshot/id").asText();
        assertThat(synced.at("/connector/id").asText()).isEqualTo(connectorId);
        assertThat(synced.at("/connector/lastSnapshotId").asText()).isEqualTo(snapshotId);
        assertThat(synced.at("/connector/lastSyncedAt").isNull()).isFalse();
        assertThat(synced.at("/snapshot/source").asText()).isEqualTo("connector_aws_iam");
        assertThat(synced.at("/snapshot/label").asText()).isEqualTo("Production AWS");
        assertThat(synced.at("/snapshot/totalNodes").asInt()).isEqualTo(4);
        assertThat(synced.at("/snapshot/totalEdges").asInt()).isEqualTo(3);
        assertThat(synced.get("warnings")).isEmpty();
        assertThat(synced.at("/summary/totalFindings").asInt()).isGreaterThan(0);
        assertThat(synced.at("/summary/criticalEscalationPaths").asInt()).isGreaterThan(0);

        // The synced snapshot flows through the normal snapshot and analysis endpoints.
        JsonNode snapshots = getJson("/api/workspaces/" + owner.workspaceId() + "/snapshots", owner.token(), 200);
        assertThat(snapshots.get("items")).hasSize(1);
        assertThat(snapshots.at("/items/0/id").asText()).isEqualTo(snapshotId);
        JsonNode analysis = getJson("/api/snapshots/" + snapshotId + "/analysis", owner.token(), 200);
        assertThat(analysis.at("/summary/totalFindings").asInt()).isEqualTo(synced.at("/summary/totalFindings").asInt());
        assertThat(getJson("/api/snapshots/" + snapshotId + "/graph", owner.token(), 200).get("nodes")).hasSize(4);

        // A provider failure returns 502 and leaves the connector and snapshots untouched.
        IamClient failing = mock(IamClient.class);
        when(failing.listUsers(any(ListUsersRequest.class))).thenThrow(IamException.builder()
                .statusCode(403)
                .awsErrorDetails(AwsErrorDetails.builder()
                        .errorCode("AccessDenied")
                        .errorMessage("denied")
                        .build())
                .build());
        when(iamClientFactory.create(any())).thenReturn(failing);
        JsonNode failed = postJson("/api/connectors/" + connectorId + "/sync", owner.token(), null, 502);
        assertThat(failed.get("message").asText()).isEqualTo("AWS IAM request failed: AccessDenied.");
        assertThat(getJson("/api/workspaces/" + owner.workspaceId() + "/snapshots", owner.token(), 200)
                .get("items")).hasSize(1);
        JsonNode afterFailure = getJson("/api/connectors?workspaceId=" + owner.workspaceId(), owner.token(), 200);
        assertThat(afterFailure.at("/items/0/lastSnapshotId").asText()).isEqualTo(snapshotId);

        // Tenant isolation on sync and delete returns 404 and does not mutate the owner's connector.
        postJson("/api/connectors/" + connectorId + "/sync", other.token(), null, 404);
        mockMvc.perform(delete("/api/connectors/{id}", connectorId)
                        .cookie(new Cookie("rbac_access", other.token())))
                .andExpect(status().isNotFound());
        postJson("/api/connectors/" + UUID.randomUUID() + "/sync", owner.token(), null, 404);
        mockMvc.perform(delete("/api/connectors/{id}", UUID.randomUUID())
                        .cookie(new Cookie("rbac_access", owner.token())))
                .andExpect(status().isNotFound());

        // Deleting a connector keeps historical snapshots.
        mockMvc.perform(delete("/api/connectors/{id}", connectorId)
                        .cookie(new Cookie("rbac_access", owner.token())))
                .andExpect(status().isNoContent());
        assertThat(getJson("/api/connectors?workspaceId=" + owner.workspaceId(), owner.token(), 200)
                .get("items")).isEmpty();
        assertThat(getJson("/api/snapshots/" + snapshotId + "/analysis", owner.token(), 200)
                .at("/snapshot/id").asText()).isEqualTo(snapshotId);
        assertThat(jdbcTemplate.queryForObject(
                "select count(*) from connector_configs where id = ?", Integer.class, UUID.fromString(connectorId)))
                .isZero();
    }

    private void stubAwsGraph(IamClient client) {
        when(client.listUsers(any(ListUsersRequest.class))).thenReturn(ListUsersResponse.builder()
                .users(User.builder().userName("alice")
                        .arn("arn:aws:iam::123456789012:user/alice").build())
                .isTruncated(false)
                .build());
        when(client.listGroups(any(ListGroupsRequest.class))).thenReturn(ListGroupsResponse.builder()
                .groups(Group.builder().groupName("admins").build())
                .isTruncated(false)
                .build());
        when(client.listRoles(any(ListRolesRequest.class))).thenReturn(ListRolesResponse.builder()
                .roles(List.of())
                .isTruncated(false)
                .build());
        when(client.listGroupsForUser(any(ListGroupsForUserRequest.class))).thenReturn(ListGroupsForUserResponse.builder()
                .groups(Group.builder().groupName("admins").build())
                .isTruncated(false)
                .build());
        when(client.listAttachedGroupPolicies(any(ListAttachedGroupPoliciesRequest.class))).thenReturn(ListAttachedGroupPoliciesResponse.builder()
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

    private Session register(String email, String workspaceName) throws Exception {
        String requestBody = objectMapper.writeValueAsString(Map.of(
                "email", email,
                "password", "StrongPass123",
                "displayName", "Connector Tester",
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
        return new Session(token, response.get("activeWorkspaceId").asText());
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

    private record Session(String token, String workspaceId) {
    }
}
