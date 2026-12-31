package com.rbacauditor.connector.provider;

import com.rbacauditor.connector.domain.ConnectorConfig;
import com.rbacauditor.connector.domain.ConnectorType;
import com.rbacauditor.connector.domain.GraphPayload;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.rbacauditor.common.ApiException;
import com.rbacauditor.graph.EdgeType;
import com.rbacauditor.graph.GraphEdgeData;
import com.rbacauditor.graph.GraphNodeData;
import com.rbacauditor.graph.NodeType;
import com.rbacauditor.graph.Sensitivity;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import software.amazon.awssdk.awscore.exception.AwsErrorDetails;
import software.amazon.awssdk.services.iam.IamClient;
import software.amazon.awssdk.services.iam.model.AttachedPolicy;
import software.amazon.awssdk.services.iam.model.GetPolicyRequest;
import software.amazon.awssdk.services.iam.model.GetPolicyResponse;
import software.amazon.awssdk.services.iam.model.GetPolicyVersionRequest;
import software.amazon.awssdk.services.iam.model.GetPolicyVersionResponse;
import software.amazon.awssdk.services.iam.model.GetRolePolicyResponse;
import software.amazon.awssdk.services.iam.model.GetUserPolicyResponse;
import software.amazon.awssdk.services.iam.model.GetRolePolicyRequest;
import software.amazon.awssdk.services.iam.model.GetUserPolicyRequest;
import software.amazon.awssdk.services.iam.model.ListAttachedRolePoliciesRequest;
import software.amazon.awssdk.services.iam.model.ListAttachedUserPoliciesRequest;
import software.amazon.awssdk.services.iam.model.ListGroupPoliciesRequest;
import software.amazon.awssdk.services.iam.model.ListGroupsRequest;
import software.amazon.awssdk.services.iam.model.ListRolePoliciesRequest;
import software.amazon.awssdk.services.iam.model.ListRolesRequest;
import software.amazon.awssdk.services.iam.model.ListUserPoliciesRequest;
import software.amazon.awssdk.services.iam.model.Group;
import software.amazon.awssdk.services.iam.model.IamException;
import software.amazon.awssdk.services.iam.model.ListAttachedGroupPoliciesRequest;
import software.amazon.awssdk.services.iam.model.ListAttachedGroupPoliciesResponse;
import software.amazon.awssdk.services.iam.model.ListAttachedRolePoliciesResponse;
import software.amazon.awssdk.services.iam.model.ListAttachedUserPoliciesResponse;
import software.amazon.awssdk.services.iam.model.ListGroupPoliciesResponse;
import software.amazon.awssdk.services.iam.model.ListGroupsForUserRequest;
import software.amazon.awssdk.services.iam.model.ListGroupsForUserResponse;
import software.amazon.awssdk.services.iam.model.ListGroupsResponse;
import software.amazon.awssdk.services.iam.model.ListRolePoliciesResponse;
import software.amazon.awssdk.services.iam.model.ListRolesResponse;
import software.amazon.awssdk.services.iam.model.ListUserPoliciesResponse;
import software.amazon.awssdk.services.iam.model.ListUsersRequest;
import software.amazon.awssdk.services.iam.model.ListUsersResponse;
import software.amazon.awssdk.services.iam.model.Policy;
import software.amazon.awssdk.services.iam.model.PolicyVersion;
import software.amazon.awssdk.services.iam.model.Role;
import software.amazon.awssdk.services.iam.model.User;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AwsIamConnectorTest {

    private static final String ACCOUNT = "123456789012";
    private static final String ADMIN_ARN = "arn:aws:iam::aws:policy/AdministratorAccess";
    private static final String READONLY_ARN = "arn:aws:iam::aws:policy/ReadOnlyAccess";

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void mapsUsersGroupsRolesPoliciesAndTrustsIntoGraph() {
        IamClient client = mock(IamClient.class);
        AwsIamConnector connector = new AwsIamConnector(config -> client, objectMapper);

        String aliceArn = "arn:aws:iam::" + ACCOUNT + ":user/alice";
        String deployerArn = "arn:aws:iam::" + ACCOUNT + ":role/Deployer";
        String breakGlassArn = "arn:aws:iam::" + ACCOUNT + ":role/BreakGlass";

        when(client.listUsers(any(ListUsersRequest.class))).thenReturn(ListUsersResponse.builder()
                .users(User.builder().userName("alice").arn(aliceArn).build())
                .isTruncated(false)
                .build());
        when(client.listGroups(any(ListGroupsRequest.class))).thenReturn(ListGroupsResponse.builder()
                .groups(Group.builder().groupName("developers").build())
                .isTruncated(false)
                .build());
        when(client.listRoles(any(ListRolesRequest.class))).thenReturn(ListRolesResponse.builder()
                .roles(
                        Role.builder().roleName("BreakGlass").arn(breakGlassArn)
                                .assumeRolePolicyDocument(trustDocument(
                                        "{\"Effect\":\"Allow\",\"Principal\":{\"AWS\":\"" + deployerArn + "\"},\"Action\":\"sts:AssumeRole\"}"))
                                .build(),
                        Role.builder().roleName("Deployer").arn(deployerArn)
                                .assumeRolePolicyDocument(trustDocument(
                                        "{\"Effect\":\"Allow\",\"Principal\":{\"AWS\":[\"" + aliceArn + "\",\"arn:aws:iam::" + ACCOUNT + ":root\"]},\"Action\":\"sts:AssumeRole\"}"))
                                .build())
                .isTruncated(false)
                .build());

        // User: member of developers + inline S3 read policy.
        when(client.listGroupsForUser(any(ListGroupsForUserRequest.class))).thenReturn(ListGroupsForUserResponse.builder()
                .groups(Group.builder().groupName("developers").build())
                .isTruncated(false)
                .build());
        when(client.listAttachedUserPolicies(any(ListAttachedUserPoliciesRequest.class))).thenReturn(ListAttachedUserPoliciesResponse.builder()
                .attachedPolicies(List.of())
                .isTruncated(false)
                .build());
        when(client.listUserPolicies(any(ListUserPoliciesRequest.class))).thenReturn(ListUserPoliciesResponse.builder()
                .policyNames("AliceS3Read")
                .isTruncated(false)
                .build());
        when(client.getUserPolicy(any(GetUserPolicyRequest.class))).thenReturn(GetUserPolicyResponse.builder()
                .policyDocument(policyDocument(
                        "{\"Effect\":\"Allow\",\"Action\":\"s3:GetObject\",\"Resource\":\"arn:aws:s3:::reports/*\"}"))
                .build());

        // Group: attached ReadOnlyAccess.
        when(client.listAttachedGroupPolicies(any(ListAttachedGroupPoliciesRequest.class))).thenReturn(ListAttachedGroupPoliciesResponse.builder()
                .attachedPolicies(AttachedPolicy.builder()
                        .policyArn(READONLY_ARN)
                        .policyName("ReadOnlyAccess")
                        .build())
                .isTruncated(false)
                .build());
        when(client.listGroupPolicies(any(ListGroupPoliciesRequest.class))).thenReturn(ListGroupPoliciesResponse.builder()
                .policyNames(List.of())
                .isTruncated(false)
                .build());

        // Roles: Deployer gets an inline write policy, BreakGlass gets AdministratorAccess.
        when(client.listAttachedRolePolicies(any(ListAttachedRolePoliciesRequest.class))).thenAnswer(invocation -> {
            software.amazon.awssdk.services.iam.model.ListAttachedRolePoliciesRequest request = invocation.getArgument(0);
            if ("BreakGlass".equals(request.roleName())) {
                return ListAttachedRolePoliciesResponse.builder()
                        .attachedPolicies(AttachedPolicy.builder()
                                .policyArn(ADMIN_ARN)
                                .policyName("AdministratorAccess")
                                .build())
                        .isTruncated(false)
                        .build();
            }
            return ListAttachedRolePoliciesResponse.builder().attachedPolicies(List.of()).isTruncated(false).build();
        });
        when(client.listRolePolicies(any(ListRolePoliciesRequest.class))).thenAnswer(invocation -> {
            software.amazon.awssdk.services.iam.model.ListRolePoliciesRequest request = invocation.getArgument(0);
            return ListRolePoliciesResponse.builder()
                    .policyNames("Deployer".equals(request.roleName()) ? List.of("DeployWrite") : List.of())
                    .isTruncated(false)
                    .build();
        });
        when(client.getRolePolicy(any(GetRolePolicyRequest.class))).thenReturn(GetRolePolicyResponse.builder()
                .policyDocument(policyDocument(
                        "{\"Effect\":\"Allow\",\"Action\":[\"s3:PutObject\"],\"Resource\":\"arn:aws:s3:::deploy-bucket/*\"}"))
                .build());

        // Managed policy documents: one URL-encoded, one plain JSON.
        String readOnlyDocument = "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":[\"s3:GetObject\",\"ec2:DescribeInstances\"],\"Resource\":\"*\"}]}";
        String adminDocument = "{\"Version\":\"2012-10-17\",\"Statement\":{\"Effect\":\"Allow\",\"Action\":\"*\",\"Resource\":\"*\"}}";
        when(client.getPolicy(any(GetPolicyRequest.class))).thenAnswer(invocation -> {
            GetPolicyRequest request = invocation.getArgument(0);
            return GetPolicyResponse.builder()
                    .policy(Policy.builder().defaultVersionId("v1").build())
                    .build();
        });
        when(client.getPolicyVersion(any(GetPolicyVersionRequest.class))).thenAnswer(invocation -> {
            GetPolicyVersionRequest request = invocation.getArgument(0);
            String document = READONLY_ARN.equals(request.policyArn())
                    ? URLEncoder.encode(readOnlyDocument, StandardCharsets.UTF_8)
                    : adminDocument;
            return GetPolicyVersionResponse.builder()
                    .policyVersion(PolicyVersion.builder().document(document).build())
                    .build();
        });

        ConnectorConfig config = ConnectorConfig.of(ConnectorType.AWS_IAM, Map.of(
                "region", "us-east-1",
                "accessKeyId", "AKIAEXAMPLE123",
                "secretAccessKey", "secret-value"));

        GraphPayload payload = connector.fetchSnapshot(config);

        assertThat(payload.warnings()).isEmpty();
        Map<String, GraphNodeData> nodes = byId(payload.nodes());
        assertThat(nodes).containsKeys(
                "user:alice", "group:developers", "role:Deployer", "role:BreakGlass",
                "policy:ReadOnlyAccess", "policy:AdministratorAccess",
                "policy:inline:user:alice:AliceS3Read", "policy:inline:role:Deployer:DeployWrite",
                "resource:aws:*", "resource:arn:aws:s3:::reports/*", "resource:arn:aws:s3:::deploy-bucket/*");
        assertThat(nodes.get("user:alice").nodeType()).isEqualTo(NodeType.USER);
        assertThat(nodes.get("user:alice").sensitivity()).isEqualTo(Sensitivity.MEDIUM);
        assertThat(nodes.get("role:Deployer").sensitivity()).isEqualTo(Sensitivity.HIGH);
        assertThat(nodes.get("role:BreakGlass").sensitivity()).isEqualTo(Sensitivity.CRITICAL);
        assertThat(nodes.get("policy:AdministratorAccess").sensitivity()).isEqualTo(Sensitivity.CRITICAL);
        assertThat(nodes.get("policy:ReadOnlyAccess").sensitivity()).isEqualTo(Sensitivity.MEDIUM);
        assertThat(nodes.get("policy:inline:user:alice:AliceS3Read").sensitivity()).isEqualTo(Sensitivity.MEDIUM);
        assertThat(nodes.get("policy:inline:role:Deployer:DeployWrite").sensitivity()).isEqualTo(Sensitivity.HIGH);
        // Wildcard resource is first seen from the read-only policy (MEDIUM) and upgraded by admin.
        assertThat(nodes.get("resource:aws:*").sensitivity()).isEqualTo(Sensitivity.CRITICAL);

        assertThat(payload.edges()).containsExactlyInAnyOrder(
                edge("user:alice", "group:developers", EdgeType.MEMBER_OF),
                edge("group:developers", "policy:ReadOnlyAccess", EdgeType.GRANTS),
                edge("policy:ReadOnlyAccess", "resource:aws:*", EdgeType.CAN_READ),
                edge("user:alice", "policy:inline:user:alice:AliceS3Read", EdgeType.GRANTS),
                edge("policy:inline:user:alice:AliceS3Read", "resource:arn:aws:s3:::reports/*", EdgeType.CAN_READ),
                edge("role:Deployer", "policy:inline:role:Deployer:DeployWrite", EdgeType.GRANTS),
                edge("policy:inline:role:Deployer:DeployWrite", "resource:arn:aws:s3:::deploy-bucket/*", EdgeType.CAN_WRITE),
                edge("role:BreakGlass", "policy:AdministratorAccess", EdgeType.GRANTS),
                edge("policy:AdministratorAccess", "resource:aws:*", EdgeType.CAN_ADMIN),
                edge("user:alice", "role:Deployer", EdgeType.ASSUMES),
                edge("role:Deployer", "role:BreakGlass", EdgeType.ASSUMES));
    }

    @Test
    void fallsBackToNameClassificationWhenManagedPolicyIsUnreadable() {
        IamClient client = mock(IamClient.class);
        AwsIamConnector connector = new AwsIamConnector(config -> client, objectMapper);

        when(client.listRoles(any(ListRolesRequest.class))).thenReturn(ListRolesResponse.builder()
                .roles(Role.builder().roleName("LegacyAdmin").arn("arn:aws:iam::" + ACCOUNT + ":role/LegacyAdmin").build())
                .isTruncated(false)
                .build());
        when(client.listAttachedRolePolicies(any(ListAttachedRolePoliciesRequest.class))).thenReturn(ListAttachedRolePoliciesResponse.builder()
                .attachedPolicies(AttachedPolicy.builder()
                        .policyArn(ADMIN_ARN)
                        .policyName("AdministratorAccess")
                        .build())
                .isTruncated(false)
                .build());
        when(client.getPolicy(any(GetPolicyRequest.class))).thenThrow(IamException.builder()
                .statusCode(403)
                .awsErrorDetails(AwsErrorDetails.builder()
                        .errorCode("AccessDenied")
                        .errorMessage("not allowed")
                        .build())
                .build());

        GraphPayload payload = connector.fetchSnapshot(config());

        assertThat(payload.warnings())
                .anySatisfy(warning -> assertThat(warning).contains("Could not read managed policy 'AdministratorAccess'")
                        .contains("AccessDenied")
                        .contains("classified by name"));
        Map<String, GraphNodeData> nodes = byId(payload.nodes());
        assertThat(nodes.get("role:LegacyAdmin").sensitivity()).isEqualTo(Sensitivity.CRITICAL);
        assertThat(nodes.get("policy:AdministratorAccess").sensitivity()).isEqualTo(Sensitivity.CRITICAL);
        assertThat(nodes.get("resource:aws:*").sensitivity()).isEqualTo(Sensitivity.CRITICAL);
        assertThat(payload.edges()).contains(
                edge("role:LegacyAdmin", "policy:AdministratorAccess", EdgeType.GRANTS),
                edge("policy:AdministratorAccess", "resource:aws:*", EdgeType.CAN_ADMIN));
    }

    @Test
    void paginatesUsersAndWarnsOnWildcardAndUnmatchedTrustPrincipals() {
        IamClient client = mock(IamClient.class);
        AwsIamConnector connector = new AwsIamConnector(config -> client, objectMapper);

        ListUsersRequest firstPageRequest = ListUsersRequest.builder().build();
        ListUsersRequest secondPageRequest = ListUsersRequest.builder().marker("page-2").build();
        when(client.listUsers(firstPageRequest)).thenReturn(ListUsersResponse.builder()
                .users(User.builder().userName("alice").build())
                .isTruncated(true)
                .marker("page-2")
                .build());
        when(client.listUsers(secondPageRequest)).thenReturn(ListUsersResponse.builder()
                .users(User.builder().userName("bob").build())
                .isTruncated(false)
                .build());
        when(client.listRoles(any(ListRolesRequest.class))).thenReturn(ListRolesResponse.builder()
                .roles(Role.builder().roleName("OpenRole")
                        .assumeRolePolicyDocument(trustDocument(
                                "{\"Effect\":\"Allow\",\"Principal\":{\"AWS\":[\"*\",\"arn:aws:iam::999999999999:user/outsider\",\"arn:aws:iam::"
                                        + ACCOUNT + ":root\",\"ec2.amazonaws.com\"]},\"Action\":\"sts:AssumeRole\"}"))
                        .build())
                .isTruncated(false)
                .build());

        GraphPayload payload = connector.fetchSnapshot(config());

        verify(client, times(1)).listUsers(firstPageRequest);
        verify(client, times(1)).listUsers(secondPageRequest);
        Map<String, GraphNodeData> nodes = byId(payload.nodes());
        assertThat(nodes).containsKeys("user:alice", "user:bob", "role:OpenRole");
        assertThat(payload.edges()).isEmpty();
        assertThat(payload.warnings()).hasSize(2);
        assertThat(payload.warnings()).anySatisfy(warning ->
                assertThat(warning).contains("Trust policy on role 'OpenRole' allows all principals (*)"));
        assertThat(payload.warnings()).anySatisfy(warning ->
                assertThat(warning).contains("Skipped 1 trust principal(s) on role 'OpenRole'"));
    }

    @Test
    void mapsAwsErrorsToBadGatewayAndEmptyAccountsToBadRequest() {
        IamClient failing = mock(IamClient.class);
        when(failing.listUsers(any(ListUsersRequest.class))).thenThrow(IamException.builder()
                .statusCode(403)
                .awsErrorDetails(AwsErrorDetails.builder()
                        .errorCode("AccessDenied")
                        .errorMessage("denied")
                        .build())
                .build());
        AwsIamConnector connector = new AwsIamConnector(config -> failing, objectMapper);

        assertThatThrownBy(() -> connector.fetchSnapshot(config()))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.BAD_GATEWAY);
                    assertThat(ex.getMessage()).isEqualTo("AWS IAM request failed: AccessDenied.");
                });

        IamClient empty = mock(IamClient.class);
        AwsIamConnector emptyConnector = new AwsIamConnector(config -> empty, objectMapper);
        assertThatThrownBy(() -> emptyConnector.fetchSnapshot(config()))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(ex.getMessage()).contains("returned no users, groups, or roles");
                });
    }

    @Test
    void validatesConfigurationAndNeverExposesSecretsInSummary() {
        AwsIamConnector connector = new AwsIamConnector(config -> mock(IamClient.class), objectMapper);
        ConnectorConfig valid = ConnectorConfig.of(ConnectorType.AWS_IAM, Map.of(
                "region", "US-EAST-1",
                "accessKeyId", "AKIAEXAMPLE123",
                "secretAccessKey", "top-secret-value",
                "sessionToken", "session-secret"));

        connector.validate(valid);
        assertThat(connector.publicSummary(valid)).containsExactly(Map.entry("region", "us-east-1"));
        assertThat(connector.publicSummary(valid).values()).doesNotContain("top-secret-value", "session-secret");

        assertThatThrownBy(() -> connector.validate(ConnectorConfig.of(ConnectorType.AWS_IAM,
                Map.of("accessKeyId", "AKIAEXAMPLE123", "secretAccessKey", "x"))))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("AWS region is required");
        assertThatThrownBy(() -> connector.validate(ConnectorConfig.of(ConnectorType.AWS_IAM,
                Map.of("region", "not a region", "accessKeyId", "AKIAEXAMPLE123", "secretAccessKey", "x"))))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("is not valid");
        assertThatThrownBy(() -> connector.validate(ConnectorConfig.of(ConnectorType.AWS_IAM,
                Map.of("region", "us-east-1", "accessKeyId", "short", "secretAccessKey", "x"))))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("access key ID");
        assertThatThrownBy(() -> connector.validate(ConnectorConfig.of(ConnectorType.AWS_IAM,
                Map.of("region", "us-east-1", "accessKeyId", "AKIAEXAMPLE123", "secretAccessKey", "x", "extra", "y"))))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("Unknown setting 'extra'");
    }

    @Test
    void buildsRealSdkClientFromStaticCredentials() {
        try (IamClient client = AwsIamConnector.buildClient(ConnectorConfig.of(ConnectorType.AWS_IAM, Map.of(
                "region", "us-east-1",
                "accessKeyId", "AKIAEXAMPLE123",
                "secretAccessKey", "secret-value",
                "sessionToken", "session-value")))) {
            assertThat(client).isNotNull();
        }
    }

    private ConnectorConfig config() {
        return ConnectorConfig.of(ConnectorType.AWS_IAM, Map.of(
                "region", "us-east-1",
                "accessKeyId", "AKIAEXAMPLE123",
                "secretAccessKey", "secret-value"));
    }

    private static String policyDocument(String statement) {
        return "{\"Version\":\"2012-10-17\",\"Statement\":[" + statement + "]}";
    }

    private static String trustDocument(String statement) {
        return "{\"Version\":\"2012-10-17\",\"Statement\":[" + statement + "]}";
    }

    private static Map<String, GraphNodeData> byId(List<GraphNodeData> nodes) {
        Map<String, GraphNodeData> result = new java.util.TreeMap<>();
        for (GraphNodeData node : nodes) {
            result.put(node.externalId(), node);
        }
        return result;
    }

    private static GraphEdgeData edge(String source, String target, EdgeType type) {
        return new GraphEdgeData(source, target, type);
    }
}
