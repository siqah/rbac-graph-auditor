package com.rbacauditor.web;

import com.rbacauditor.workspace.domain.Workspace;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.rbacauditor.connector.provider.IamClientFactory;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import software.amazon.awssdk.services.iam.IamClient;
import software.amazon.awssdk.services.iam.model.AttachedPolicy;
import software.amazon.awssdk.services.iam.model.GetPolicyRequest;
import software.amazon.awssdk.services.iam.model.GetPolicyResponse;
import software.amazon.awssdk.services.iam.model.GetPolicyVersionRequest;
import software.amazon.awssdk.services.iam.model.GetPolicyVersionResponse;
import software.amazon.awssdk.services.iam.model.Group;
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
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties =
        "spring.datasource.url=jdbc:h2:mem:rbac_roles_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1")
@AutoConfigureMockMvc
@ActiveProfiles("test")
class WorkspaceRolesIntegrationTest {

    private static final String ADMIN_ARN = "arn:aws:iam::aws:policy/AdministratorAccess";
    private static final String POLICY_JSON = """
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

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private IamClientFactory iamClientFactory;

    @Test
    void workspaceRolesEnforcePermissionsAndOwnerMemberManagement() throws Exception {
        Session owner = register("Role-Owner-" + System.nanoTime() + "@Example.com", "Owner Workspace");
        Session editor = register("Role-Editor-" + System.nanoTime() + "@Example.com", "Editor Own Workspace");
        Session viewer = register("Role-Viewer-" + System.nanoTime() + "@Example.com", "Viewer Own Workspace");
        Session outsider = register("Role-Outsider-" + System.nanoTime() + "@Example.com", "Outsider Workspace");
        String workspaceId = owner.workspaceId();

        // Unauthenticated and foreign member reads are rejected.
        mockMvc.perform(get("/api/workspaces/{id}/members", workspaceId)).andExpect(status().isUnauthorized());
        getJson("/api/workspaces/" + workspaceId + "/members", outsider.token(), 404);

        // Only existing registered users can be added, with valid roles and no duplicates.
        postJson("/api/workspaces/" + workspaceId + "/members", owner.token(),
                body(Map.of("email", "nobody-" + System.nanoTime() + "@example.com", "role", "VIEWER")), 404);
        postJson("/api/workspaces/" + workspaceId + "/members", owner.token(),
                body(Map.of("email", editor.email(), "role", "ADMIN")), 400);
        postJson("/api/workspaces/" + workspaceId + "/members", owner.token(),
                body(Map.of("email", "not-an-email", "role", "VIEWER")), 400);
        postJson("/api/workspaces/" + workspaceId + "/members", owner.token(),
                body(Map.of("email", editor.email())), 400);
        // Outsiders cannot manage members even before any members are added.
        postJson("/api/workspaces/" + workspaceId + "/members", outsider.token(),
                body(Map.of("email", viewer.email(), "role", "VIEWER")), 404);

        JsonNode addedEditor = postJson("/api/workspaces/" + workspaceId + "/members", owner.token(),
                body(Map.of("email", editor.email().toUpperCase(), "role", "EDITOR")), 201);
        assertThat(addedEditor.get("userId").asText()).isEqualTo(editor.userId());
        assertThat(addedEditor.get("email").asText()).isEqualTo(editor.email());
        assertThat(addedEditor.get("displayName").asText()).isEqualTo("Role Tester");
        assertThat(addedEditor.get("role").asText()).isEqualTo("EDITOR");
        assertThat(addedEditor.get("joinedAt").isNull()).isFalse();
        JsonNode addedViewer = postJson("/api/workspaces/" + workspaceId + "/members", owner.token(),
                body(Map.of("email", viewer.email(), "role", "VIEWER")), 201);
        assertThat(addedViewer.get("role").asText()).isEqualTo("VIEWER");
        postJson("/api/workspaces/" + workspaceId + "/members", owner.token(),
                body(Map.of("email", editor.email(), "role", "VIEWER")), 409);

        // Sessions report the assigned roles; all members can list the team.
        assertWorkspaceRole(editor, workspaceId, "EDITOR");
        assertWorkspaceRole(viewer, workspaceId, "VIEWER");
        assertThat(getJson("/api/auth/me", editor.token(), 200).get("workspaces")).hasSize(2);
        JsonNode members = getJson("/api/workspaces/" + workspaceId + "/members", viewer.token(), 200);
        assertThat(members.get("items")).hasSize(3);
        assertThat(members.get("page").asInt()).isZero();
        assertThat(members.get("size").asInt()).isEqualTo(50);
        assertThat(members.get("totalItems").asLong()).isEqualTo(3);
        assertThat(members.get("totalPages").asInt()).isEqualTo(1);
        assertThat(members.get("hasNext").asBoolean()).isFalse();
        assertThat(members.get("hasPrevious").asBoolean()).isFalse();
        assertThat(members.at("/items/0/userId").asText()).isEqualTo(owner.userId());
        assertThat(members.at("/items/0/role").asText()).isEqualTo("OWNER");
        assertThat(members.at("/items/1/role").asText()).isEqualTo("EDITOR");
        assertThat(members.at("/items/2/role").asText()).isEqualTo("VIEWER");
        JsonNode secondMemberPage = getJson(
                "/api/workspaces/" + workspaceId + "/members?page=1&size=2", viewer.token(), 200);
        assertThat(secondMemberPage.get("items")).hasSize(1);
        assertThat(secondMemberPage.get("totalItems").asLong()).isEqualTo(3);
        assertThat(secondMemberPage.get("totalPages").asInt()).isEqualTo(2);
        assertThat(secondMemberPage.get("hasNext").asBoolean()).isFalse();
        assertThat(secondMemberPage.get("hasPrevious").asBoolean()).isTrue();
        assertThat(secondMemberPage.at("/items/0/role").asText()).isEqualTo("VIEWER");
        getJson("/api/workspaces/" + workspaceId + "/members?page=-1", viewer.token(), 400);
        getJson("/api/workspaces/" + workspaceId + "/members?size=201", viewer.token(), 400);
        // Non-owner members cannot manage members.
        postJson("/api/workspaces/" + workspaceId + "/members", editor.token(),
                body(Map.of("email", outsider.email(), "role", "VIEWER")), 403);
        postJson("/api/workspaces/" + workspaceId + "/members", viewer.token(),
                body(Map.of("email", outsider.email(), "role", "VIEWER")), 403);

        // Owner uploads a baseline snapshot so read/simulate/drift checks have data.
        String snapshotId = upload(owner.token(), workspaceId, "baseline.json", "baseline", 201)
                .at("/snapshot/id").asText();

        // VIEWER can read everything and simulate, but cannot mutate workspace data.
        assertThat(getJson("/api/workspaces/" + workspaceId + "/snapshots", viewer.token(), 200)
                .get("items")).hasSize(1);
        getJson("/api/snapshots/" + snapshotId, viewer.token(), 200);
        getJson("/api/snapshots/" + snapshotId + "/graph", viewer.token(), 200);
        getJson("/api/snapshots/" + snapshotId + "/analysis", viewer.token(), 200);
        postJson("/api/snapshots/" + snapshotId + "/simulate", viewer.token(),
                "{\"removedEdgeIds\":[]}", 200);
        getJson("/api/workspaces/" + workspaceId + "/drift?base=" + snapshotId + "&compare=" + snapshotId,
                viewer.token(), 200);
        assertThat(getJson("/api/workspaces/" + workspaceId + "/audit-logs", viewer.token(), 200)
                .get("items").size()).isGreaterThan(0);
        getJson("/api/workspaces/" + workspaceId + "/members", viewer.token(), 200);

        upload(viewer.token(), workspaceId, "viewer.json", "viewer upload", 403);
        postJson("/api/workspaces/" + workspaceId + "/snapshots/demo", viewer.token(), null, 403);
        postJson("/api/connectors", viewer.token(), body(connectorBody(workspaceId, "Viewer AWS")), 403);

        // EDITOR can write snapshots, demo data, and connectors, but cannot manage members.
        String editorSnapshotId = upload(editor.token(), workspaceId, "editor.json", "editor upload", 201)
                .at("/snapshot/id").asText();
        assertThat(editorSnapshotId).isNotEqualTo(snapshotId);
        assertThat(getJson("/api/workspaces/" + workspaceId + "/snapshots", owner.token(), 200)
                .get("items")).hasSize(2);
        JsonNode demoLoaded = postJson("/api/workspaces/" + workspaceId + "/snapshots/demo",
                editor.token(), null, 201);
        assertThat(demoLoaded.get("snapshots")).hasSize(2);
        assertThat(getJson("/api/workspaces/" + workspaceId + "/snapshots", owner.token(), 200)
                .get("items")).hasSize(4);

        JsonNode connector = postJson("/api/connectors", editor.token(),
                body(connectorBody(workspaceId, "Editor AWS")), 201);
        String connectorId = connector.get("id").asText();
        // A VIEWER cannot sync or delete an existing connector.
        postJson("/api/connectors/" + connectorId + "/sync", viewer.token(), null, 403);
        deleteReq("/api/connectors/" + connectorId, viewer.token(), 403);
        // An EDITOR can sync and delete it; an outsider gets 404 everywhere.
        IamClient iamClient = mock(IamClient.class);
        stubAwsGraph(iamClient);
        when(iamClientFactory.create(any())).thenReturn(iamClient);
        JsonNode synced = postJson("/api/connectors/" + connectorId + "/sync", editor.token(), null, 200);
        assertThat(synced.at("/snapshot/source").asText()).isEqualTo("connector_aws_iam");
        postJson("/api/connectors/" + connectorId + "/sync", outsider.token(), null, 404);
        deleteReq("/api/connectors/" + connectorId, outsider.token(), 404);
        deleteReq("/api/connectors/" + connectorId, editor.token(), 204);

        postJson("/api/workspaces/" + workspaceId + "/members", editor.token(),
                body(Map.of("email", viewer.email(), "role", "VIEWER")), 403);
        patchReq("/api/workspaces/" + workspaceId + "/members/" + viewer.userId(), editor.token(),
                body(Map.of("role", "EDITOR")), 403);
        deleteReq("/api/workspaces/" + workspaceId + "/members/" + viewer.userId(), editor.token(), 403);

        // Outsiders cannot read or mutate any workspace-scoped endpoint.
        getJson("/api/workspaces/" + workspaceId + "/snapshots", outsider.token(), 404);
        getJson("/api/snapshots/" + snapshotId + "/analysis", outsider.token(), 404);
        getJson("/api/workspaces/" + workspaceId + "/drift?base=" + snapshotId + "&compare=" + snapshotId,
                outsider.token(), 404);
        getJson("/api/workspaces/" + workspaceId + "/audit-logs", outsider.token(), 404);
        upload(outsider.token(), workspaceId, "outsider.json", "outsider", 404);
        postJson("/api/workspaces/" + workspaceId + "/snapshots/demo", outsider.token(), null, 404);
        postJson("/api/connectors", outsider.token(), body(connectorBody(workspaceId, "Outsider AWS")), 404);

        // The last owner cannot be demoted or removed.
        JsonNode selfDemote = patchReq("/api/workspaces/" + workspaceId + "/members/" + owner.userId(),
                owner.token(), body(Map.of("role", "VIEWER")), 409);
        assertThat(selfDemote.get("message").asText()).isEqualTo("A workspace must have at least one owner.");
        JsonNode selfRemove = deleteReqJson("/api/workspaces/" + workspaceId + "/members/" + owner.userId(),
                owner.token(), 409);
        assertThat(selfRemove.get("message").asText()).isEqualTo("A workspace must have at least one owner.");
        patchReq("/api/workspaces/" + workspaceId + "/members/" + UUID.randomUUID(), owner.token(),
                body(Map.of("role", "VIEWER")), 404);
        patchReq("/api/workspaces/" + workspaceId + "/members/" + outsider.userId(), owner.token(),
                body(Map.of("role", "VIEWER")), 404);
        deleteReq("/api/workspaces/" + workspaceId + "/members/" + UUID.randomUUID(), owner.token(), 404);
        // Re-asserting the current role is a no-op.
        JsonNode sameRole = patchReq("/api/workspaces/" + workspaceId + "/members/" + owner.userId(),
                owner.token(), body(Map.of("role", "OWNER")), 200);
        assertThat(sameRole.get("role").asText()).isEqualTo("OWNER");

        // With two owners the original owner can be demoted to EDITOR; the new last owner
        // is then protected from self-demotion and cannot be managed by the EDITOR.
        JsonNode promoted = patchReq("/api/workspaces/" + workspaceId + "/members/" + editor.userId(),
                owner.token(), body(Map.of("role", "OWNER")), 200);
        assertThat(promoted.get("role").asText()).isEqualTo("OWNER");
        JsonNode demoted = patchReq("/api/workspaces/" + workspaceId + "/members/" + owner.userId(),
                editor.token(), body(Map.of("role", "EDITOR")), 200);
        assertThat(demoted.get("role").asText()).isEqualTo("EDITOR");
        JsonNode lastOwnerDemote = patchReq("/api/workspaces/" + workspaceId + "/members/" + editor.userId(),
                editor.token(), body(Map.of("role", "EDITOR")), 409);
        assertThat(lastOwnerDemote.get("message").asText()).isEqualTo("A workspace must have at least one owner.");
        JsonNode editorManageDenied = patchReq("/api/workspaces/" + workspaceId + "/members/" + viewer.userId(),
                owner.token(), body(Map.of("role", "EDITOR")), 403);
        assertThat(editorManageDenied.get("message").asText())
                .isEqualTo("Only workspace owners can manage members.");

        // Removing members revokes access immediately and is audited.
        deleteReq("/api/workspaces/" + workspaceId + "/members/" + owner.userId(), editor.token(), 204);
        getJson("/api/workspaces/" + workspaceId + "/members", owner.token(), 404);
        getJson("/api/workspaces/" + workspaceId + "/snapshots", owner.token(), 404);
        deleteReq("/api/workspaces/" + workspaceId + "/members/" + viewer.userId(), editor.token(), 204);
        getJson("/api/workspaces/" + workspaceId + "/snapshots", viewer.token(), 404);
        JsonNode finalMembers = getJson("/api/workspaces/" + workspaceId + "/members", editor.token(), 200);
        assertThat(finalMembers.get("items")).hasSize(1);
        assertThat(finalMembers.at("/items/0/userId").asText()).isEqualTo(editor.userId());
        assertThat(finalMembers.at("/items/0/role").asText()).isEqualTo("OWNER");

        // Member changes are recorded in the workspace audit trail.
        JsonNode auditLogs = getJson("/api/workspaces/" + workspaceId + "/audit-logs", editor.token(), 200);
        List<JsonNode> added = findAllAudit(auditLogs, "member.added");
        assertThat(added).hasSize(2);
        assertThat(added.get(0).get("actorLabel").asText()).isEqualTo(owner.email());
        assertThat(added.get(0).at("/metadata/role").asText()).isIn("EDITOR", "VIEWER");
        List<JsonNode> roleChanges = findAllAudit(auditLogs, "member.role_changed");
        assertThat(roleChanges).hasSize(2);
        assertThat(roleChanges.get(0).at("/metadata/previousRole").asText()).isEqualTo("OWNER");
        assertThat(roleChanges.get(0).at("/metadata/role").asText()).isEqualTo("EDITOR");
        assertThat(roleChanges.get(0).get("actorLabel").asText()).isEqualTo(editor.email());
        assertThat(roleChanges.get(1).at("/metadata/previousRole").asText()).isEqualTo("EDITOR");
        assertThat(roleChanges.get(1).at("/metadata/role").asText()).isEqualTo("OWNER");
        assertThat(roleChanges.get(1).get("actorLabel").asText()).isEqualTo(owner.email());
        List<JsonNode> removed = findAllAudit(auditLogs, "member.removed");
        assertThat(removed).hasSize(2);
        assertThat(removed.get(0).at("/metadata/email").asText()).isEqualTo(viewer.email());
        assertThat(removed.get(0).at("/metadata/role").asText()).isEqualTo("VIEWER");
        assertThat(removed.get(0).get("actorLabel").asText()).isEqualTo(editor.email());
        assertThat(removed.get(1).at("/metadata/email").asText()).isEqualTo(owner.email());
        assertThat(removed.get(1).at("/metadata/role").asText()).isEqualTo("EDITOR");
        assertThat(removed.get(1).get("actorLabel").asText()).isEqualTo(editor.email());
    }

    private void assertWorkspaceRole(Session session, String workspaceId, String expectedRole) throws Exception {
        JsonNode me = getJson("/api/auth/me", session.token(), 200);
        JsonNode found = null;
        for (JsonNode workspace : me.get("workspaces")) {
            if (workspaceId.equals(workspace.get("id").asText())) {
                found = workspace;
            }
        }
        assertThat(found).as("workspace membership in /api/auth/me").isNotNull();
        assertThat(found.get("role").asText()).isEqualTo(expectedRole);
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

    private Map<String, Object> connectorBody(String workspaceId, String name) {
        return Map.of(
                "workspaceId", workspaceId,
                "name", name,
                "type", "AWS_IAM",
                "config", Map.of(
                        "region", "us-east-1",
                        "accessKeyId", "AKIAEXAMPLE123",
                        "secretAccessKey", "super-secret-value"));
    }

    private List<JsonNode> findAllAudit(JsonNode entries, String action) {
        List<JsonNode> matches = new ArrayList<>();
        for (JsonNode entry : entries.get("items")) {
            if (action.equals(entry.get("action").asText())) {
                matches.add(entry);
            }
        }
        return matches;
    }

    private Session register(String email, String workspaceName) throws Exception {
        String requestBody = objectMapper.writeValueAsString(Map.of(
                "email", email,
                "password", "StrongPass123",
                "displayName", "Role Tester",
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
        return new Session(
                token,
                response.get("activeWorkspaceId").asText(),
                response.at("/user/id").asText(),
                response.at("/user/email").asText());
    }

    private String body(Map<String, Object> payload) throws Exception {
        return objectMapper.writeValueAsString(payload);
    }

    private JsonNode upload(String token, String workspaceId, String filename, String label, int expectedStatus) throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", filename, MediaType.APPLICATION_JSON_VALUE, POLICY_JSON.getBytes(StandardCharsets.UTF_8));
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

    private JsonNode patchReq(String url, String token, String requestBody, int expectedStatus) throws Exception {
        MvcResult result = mockMvc.perform(patch(url)
                        .contentType(MediaType.APPLICATION_JSON)
                        .cookie(new Cookie("rbac_access", token))
                        .content(requestBody))
                .andExpect(status().is(expectedStatus))
                .andReturn();
        String content = result.getResponse().getContentAsString();
        return content.isBlank() ? objectMapper.nullNode() : objectMapper.readTree(content);
    }

    private JsonNode deleteReqJson(String url, String token, int expectedStatus) throws Exception {
        MvcResult result = mockMvc.perform(delete(url).cookie(new Cookie("rbac_access", token)))
                .andExpect(status().is(expectedStatus))
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private void deleteReq(String url, String token, int expectedStatus) throws Exception {
        mockMvc.perform(delete(url).cookie(new Cookie("rbac_access", token)))
                .andExpect(status().is(expectedStatus));
    }

    private String cookieValue(String setCookieHeader) {
        int start = setCookieHeader.indexOf('=') + 1;
        int end = setCookieHeader.indexOf(';');
        return end > start ? setCookieHeader.substring(start, end) : setCookieHeader.substring(start);
    }

    private record Session(String token, String workspaceId, String userId, String email) {
    }
}
