package com.rbacauditor.connector.provider;

import com.rbacauditor.connector.domain.ConnectorConfig;
import com.rbacauditor.connector.domain.ConnectorType;
import com.rbacauditor.connector.domain.GraphPayload;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.rbacauditor.common.ApiException;
import com.rbacauditor.graph.EdgeType;
import com.rbacauditor.graph.NodeType;
import com.rbacauditor.graph.Sensitivity;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.AwsCredentials;
import software.amazon.awssdk.auth.credentials.AwsSessionCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.awscore.exception.AwsErrorDetails;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.iam.IamClient;
import software.amazon.awssdk.services.iam.model.AttachedPolicy;
import software.amazon.awssdk.services.iam.model.GetGroupPolicyRequest;
import software.amazon.awssdk.services.iam.model.GetGroupPolicyResponse;
import software.amazon.awssdk.services.iam.model.GetPolicyRequest;
import software.amazon.awssdk.services.iam.model.GetPolicyResponse;
import software.amazon.awssdk.services.iam.model.GetPolicyVersionRequest;
import software.amazon.awssdk.services.iam.model.GetPolicyVersionResponse;
import software.amazon.awssdk.services.iam.model.GetRolePolicyRequest;
import software.amazon.awssdk.services.iam.model.GetRolePolicyResponse;
import software.amazon.awssdk.services.iam.model.GetUserPolicyRequest;
import software.amazon.awssdk.services.iam.model.GetUserPolicyResponse;
import software.amazon.awssdk.services.iam.model.Group;
import software.amazon.awssdk.services.iam.model.IamException;
import software.amazon.awssdk.services.iam.model.ListAttachedGroupPoliciesRequest;
import software.amazon.awssdk.services.iam.model.ListAttachedGroupPoliciesResponse;
import software.amazon.awssdk.services.iam.model.ListAttachedRolePoliciesRequest;
import software.amazon.awssdk.services.iam.model.ListAttachedRolePoliciesResponse;
import software.amazon.awssdk.services.iam.model.ListAttachedUserPoliciesRequest;
import software.amazon.awssdk.services.iam.model.ListAttachedUserPoliciesResponse;
import software.amazon.awssdk.services.iam.model.ListGroupPoliciesRequest;
import software.amazon.awssdk.services.iam.model.ListGroupPoliciesResponse;
import software.amazon.awssdk.services.iam.model.ListGroupsForUserRequest;
import software.amazon.awssdk.services.iam.model.ListGroupsForUserResponse;
import software.amazon.awssdk.services.iam.model.ListGroupsRequest;
import software.amazon.awssdk.services.iam.model.ListGroupsResponse;
import software.amazon.awssdk.services.iam.model.ListRolePoliciesRequest;
import software.amazon.awssdk.services.iam.model.ListRolePoliciesResponse;
import software.amazon.awssdk.services.iam.model.ListRolesRequest;
import software.amazon.awssdk.services.iam.model.ListRolesResponse;
import software.amazon.awssdk.services.iam.model.ListUserPoliciesRequest;
import software.amazon.awssdk.services.iam.model.ListUserPoliciesResponse;
import software.amazon.awssdk.services.iam.model.ListUsersRequest;
import software.amazon.awssdk.services.iam.model.ListUsersResponse;
import software.amazon.awssdk.services.iam.model.Policy;
import software.amazon.awssdk.services.iam.model.Role;
import software.amazon.awssdk.services.iam.model.User;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * Pulls IAM users, groups, roles, managed and inline policies, and role trust relationships
 * through the AWS SDK v2 and maps them onto the canonical access graph:
 *
 * <ul>
 *   <li>user → group {@code MEMBER_OF}, memberships from {@code ListGroupsForUser}</li>
 *   <li>user/group/role → policy {@code GRANTS} for attached managed and inline policies</li>
 *   <li>policy → resource edges classified from policy statements ({@code CAN_READ},
 *       {@code CAN_WRITE}, {@code CAN_ADMIN}); full-admin statements ({@code *}, {@code iam:*})
 *       are {@code CRITICAL}, read-only statements {@code MEDIUM}, other actions {@code HIGH}</li>
 *   <li>trusted IAM users/roles → role {@code ASSUMES} from {@code AssumeRolePolicyDocument}</li>
 * </ul>
 *
 * <p>Role sensitivity follows the strongest policy attached to it (CRITICAL for admin,
 * HIGH for write/mutating access, MEDIUM for read-only, LOW when none). Service principals,
 * account-root trusts, and principals outside the account are skipped; wildcard trusts and
 * unreadable policy documents are reported as warnings.</p>
 */
@Component
public class AwsIamConnector implements SnapshotConnector {

    private static final Pattern REGION_PATTERN = Pattern.compile("^[a-z]{2}(-[a-z0-9]+)+-\\d+$", Pattern.CASE_INSENSITIVE);
    private static final String ALL_RESOURCES_ID = "resource:aws:*";
    private static final String ALL_RESOURCES_LABEL = "All AWS resources (*)";

    private final IamClientFactory clientFactory;
    private final ObjectMapper objectMapper;

    @Autowired
    public AwsIamConnector(IamClientFactory clientFactory, ObjectMapper objectMapper) {
        this.clientFactory = clientFactory;
        this.objectMapper = objectMapper;
    }

    @Override
    public ConnectorType type() {
        return ConnectorType.AWS_IAM;
    }

    @Override
    public void validate(ConnectorConfig config) {
        config.allowOnly("region", "accessKeyId", "secretAccessKey", "sessionToken");
        String region = config.requireText("region", "AWS region is required.");
        if (!REGION_PATTERN.matcher(region).matches()) {
            throw ApiException.badRequest(
                    "AWS region '" + ConnectorIds.label(region, region) + "' is not valid. Use a region such as us-east-1.");
        }
        String accessKeyId = config.requireText("accessKeyId", "AWS access key ID is required.");
        if (accessKeyId.length() < 8 || accessKeyId.length() > 128 || accessKeyId.chars().anyMatch(Character::isWhitespace)) {
            throw ApiException.badRequest("AWS access key ID must be 8-128 characters without whitespace.");
        }
        String secretAccessKey = config.requireText("secretAccessKey", "AWS secret access key is required.");
        if (secretAccessKey.length() > 256) {
            throw ApiException.badRequest("AWS secret access key is too long.");
        }
        String sessionToken = config.optionalText("sessionToken");
        if (sessionToken != null && sessionToken.length() > 2048) {
            throw ApiException.badRequest("AWS session token is too long.");
        }
    }

    @Override
    public Map<String, Object> publicSummary(ConnectorConfig config) {
        String region = config.optionalText("region");
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("region", region == null ? "" : region.toLowerCase(Locale.ROOT));
        return summary;
    }

    @Override
    public GraphPayload fetchSnapshot(ConnectorConfig config) {
        validate(config);
        String region = config.optionalText("region").toLowerCase(Locale.ROOT);
        try (IamClient client = clientFactory.create(config)) {
            return fetch(client, region);
        } catch (IamException ex) {
            throw ApiException.badGateway("AWS IAM request failed: " + describeAwsError(ex) + ".");
        } catch (SdkException ex) {
            throw ApiException.badGateway("AWS IAM request failed: " + safeSdkMessage(ex) + ".");
        }
    }

    static IamClient buildClient(ConnectorConfig config) {
        String region = config.requireText("region", "AWS region is required.").toLowerCase(Locale.ROOT);
        String accessKeyId = config.requireText("accessKeyId", "AWS access key ID is required.");
        String secretAccessKey = config.requireText("secretAccessKey", "AWS secret access key is required.");
        String sessionToken = config.optionalText("sessionToken");
        AwsCredentials credentials = sessionToken == null
                ? AwsBasicCredentials.create(accessKeyId, secretAccessKey)
                : AwsSessionCredentials.create(accessKeyId, secretAccessKey, sessionToken);
        return IamClient.builder()
                .region(Region.of(region))
                .credentialsProvider(StaticCredentialsProvider.create(credentials))
                .build();
    }

    private GraphPayload fetch(IamClient client, String region) {
        List<String> warnings = new ArrayList<>();

        List<User> users = new ArrayList<>(listUsers(client));
        users.sort(Comparator.comparing(User::userName, String.CASE_INSENSITIVE_ORDER));
        List<Group> groups = new ArrayList<>(listGroups(client));
        groups.sort(Comparator.comparing(Group::groupName, String.CASE_INSENSITIVE_ORDER));
        List<Role> roles = new ArrayList<>(listRoles(client));
        roles.sort(Comparator.comparing(Role::roleName, String.CASE_INSENSITIVE_ORDER));

        if (users.isEmpty() && groups.isEmpty() && roles.isEmpty()) {
            throw ApiException.badRequest(
                    "AWS IAM returned no users, groups, or roles for region '" + region + "'.");
        }

        ConnectorGraphBuilder builder = new ConnectorGraphBuilder();

        Map<String, String> principalIdByArn = new HashMap<>();
        Map<String, String> groupIdByName = new HashMap<>();
        for (User user : users) {
            String userId = userId(user.userName());
            builder.addNode(userId, NodeType.USER, Sensitivity.LOW, user.userName());
            if (user.arn() != null) {
                principalIdByArn.put(user.arn(), userId);
            }
        }
        for (Group group : groups) {
            String groupId = groupId(group.groupName());
            builder.addNode(groupId, NodeType.GROUP, Sensitivity.LOW, group.groupName());
            groupIdByName.put(group.groupName(), groupId);
        }
        for (Role role : roles) {
            String roleId = roleId(role.roleName());
            builder.addNode(roleId, NodeType.ROLE, Sensitivity.LOW, role.roleName());
            if (role.arn() != null) {
                principalIdByArn.put(role.arn(), roleId);
            }
        }

        ManagedPolicyRegistry managedPolicies = new ManagedPolicyRegistry(client, builder, warnings);

        // Users: group memberships, attached managed policies, inline policies.
        for (User user : users) {
            String userId = userId(user.userName());
            for (Group membership : listGroupsForUser(client, user.userName())) {
                String groupId = groupIdByName.get(membership.groupName());
                if (groupId != null) {
                    builder.addEdge(userId, groupId, EdgeType.MEMBER_OF);
                }
            }
            for (AttachedPolicy attached : listAttachedUserPolicies(client, user.userName())) {
                Sensitivity policySensitivity = managedPolicies.attach(userId, attached);
                upgradeNode(builder, userId, NodeType.USER, policySensitivity, user.userName());
            }
            for (String policyName : listUserPolicies(client, user.userName())) {
                GetUserPolicyResponse response = client.getUserPolicy(GetUserPolicyRequest.builder()
                        .userName(user.userName())
                        .policyName(policyName)
                        .build());
                String document = response == null ? null : response.policyDocument();
                Sensitivity policySensitivity = addInlinePolicy(
                        builder, warnings, userId, "user", user.userName(), policyName, document);
                upgradeNode(builder, userId, NodeType.USER, policySensitivity, user.userName());
            }
        }

        // Groups: attached managed policies, inline policies.
        for (Group group : groups) {
            String groupId = groupIdByName.get(group.groupName());
            for (AttachedPolicy attached : listAttachedGroupPolicies(client, group.groupName())) {
                managedPolicies.attach(groupId, attached);
            }
            for (String policyName : listGroupPolicies(client, group.groupName())) {
                GetGroupPolicyResponse response = client.getGroupPolicy(GetGroupPolicyRequest.builder()
                        .groupName(group.groupName())
                        .policyName(policyName)
                        .build());
                String document = response == null ? null : response.policyDocument();
                addInlinePolicy(builder, warnings, groupId, "group", group.groupName(), policyName, document);
            }
        }

        // Roles: attached managed policies, inline policies, trust relationships.
        for (Role role : roles) {
            String roleId = roleId(role.roleName());
            Sensitivity roleSensitivity = Sensitivity.LOW;
            for (AttachedPolicy attached : listAttachedRolePolicies(client, role.roleName())) {
                roleSensitivity = maxSensitivity(roleSensitivity, managedPolicies.attach(roleId, attached));
            }
            for (String policyName : listRolePolicies(client, role.roleName())) {
                GetRolePolicyResponse response = client.getRolePolicy(GetRolePolicyRequest.builder()
                        .roleName(role.roleName())
                        .policyName(policyName)
                        .build());
                String document = response == null ? null : response.policyDocument();
                roleSensitivity = maxSensitivity(roleSensitivity,
                        addInlinePolicy(builder, warnings, roleId, "role", role.roleName(), policyName, document));
            }
            builder.addNode(roleId, NodeType.ROLE, roleSensitivity, role.roleName());
            addTrustEdges(builder, warnings, role, roleId, principalIdByArn);
        }

        return builder.build(warnings);
    }

    // -------------------------------------------------------------------------
    // Managed and inline policies
    // -------------------------------------------------------------------------

    private final class ManagedPolicyRegistry {

        private final IamClient client;
        private final ConnectorGraphBuilder builder;
        private final List<String> warnings;
        private final Map<String, PolicyAnalysis> analysisByArn = new HashMap<>();
        private final Map<String, String> nodeIdByArn = new HashMap<>();
        private final Set<String> usedPolicyIds = new HashSet<>();

        private ManagedPolicyRegistry(IamClient client, ConnectorGraphBuilder builder, List<String> warnings) {
            this.client = client;
            this.builder = builder;
            this.warnings = warnings;
        }

        private Sensitivity attach(String principalId, AttachedPolicy attached) {
            String arn = attached.policyArn();
            String name = attached.policyName() == null || attached.policyName().isBlank()
                    ? lastPathSegment(arn)
                    : attached.policyName();
            if (arn == null || arn.isBlank()) {
                warnings.add("Skipped attached managed policy without an ARN on '" + principalId + "'.");
                return Sensitivity.LOW;
            }
            PolicyAnalysis analysis = analysisByArn.computeIfAbsent(arn, key -> loadAnalysis(key, name));
            String policyNodeId = nodeIdByArn.get(arn);
            if (policyNodeId == null) {
                String baseId = ConnectorIds.externalId("policy:" + name);
                String candidate = baseId;
                if (usedPolicyIds.contains(candidate)) {
                    candidate = ConnectorIds.externalId("policy:" + name + ":" + ConnectorIds.shortHash(arn));
                }
                usedPolicyIds.add(candidate);
                nodeIdByArn.put(arn, candidate);
                policyNodeId = candidate;
                builder.addNode(policyNodeId, NodeType.POLICY, analysis.sensitivity(), name);
                addGrants(policyNodeId, analysis);
            }
            builder.addEdge(principalId, policyNodeId, EdgeType.GRANTS);
            return analysis.sensitivity();
        }

        private PolicyAnalysis loadAnalysis(String arn, String name) {
            try {
                GetPolicyResponse policyResponse = client.getPolicy(GetPolicyRequest.builder().policyArn(arn).build());
                Policy policy = policyResponse == null ? null : policyResponse.policy();
                String versionId = policy == null ? null : policy.defaultVersionId();
                if (versionId == null || versionId.isBlank()) {
                    throw new IllegalArgumentException("missing default version");
                }
                GetPolicyVersionResponse versionResponse = client.getPolicyVersion(GetPolicyVersionRequest.builder()
                        .policyArn(arn)
                        .versionId(versionId)
                        .build());
                String document = versionResponse == null || versionResponse.policyVersion() == null
                        ? null
                        : versionResponse.policyVersion().document();
                if (document == null || document.isBlank()) {
                    throw new IllegalArgumentException("empty policy document");
                }
                return parsePolicyDocument(decodePolicyDocument(document));
            } catch (IamException ex) {
                warnings.add("Could not read managed policy '" + name + "' (" + describeAwsError(ex)
                        + "); classified by name.");
                return fallbackAnalysis(name);
            } catch (RuntimeException ex) {
                warnings.add("Could not parse managed policy '" + name + "'; classified by name.");
                return fallbackAnalysis(name);
            }
        }

        private void addGrants(String policyNodeId, PolicyAnalysis analysis) {
            for (PolicyGrant grant : analysis.grants()) {
                builder.addNode(grant.resourceExternalId(), NodeType.RESOURCE, grant.sensitivity(), grant.resourceLabel());
                builder.addEdge(policyNodeId, grant.resourceExternalId(), grant.edgeType());
            }
        }
    }

    private Sensitivity addInlinePolicy(ConnectorGraphBuilder builder, List<String> warnings,
                                        String principalId, String ownerKind, String ownerName,
                                        String policyName, String rawDocument) {
        String nodeId = ConnectorIds.externalId(
                "policy:inline:" + ownerKind + ":" + ownerName + ":" + policyName);
        String label = policyName + " (inline · " + ownerKind + " " + ownerName + ")";
        PolicyAnalysis analysis;
        try {
            String document = decodePolicyDocument(rawDocument);
            if (document == null || document.isBlank()) {
                throw new IllegalArgumentException("empty policy document");
            }
            analysis = parsePolicyDocument(document);
        } catch (RuntimeException ex) {
            warnings.add("Could not parse inline policy '" + policyName + "' on " + ownerKind
                    + " '" + ownerName + "'; skipped.");
            analysis = new PolicyAnalysis(Sensitivity.MEDIUM, List.of());
        }
        builder.addNode(nodeId, NodeType.POLICY, analysis.sensitivity(), label);
        for (PolicyGrant grant : analysis.grants()) {
            builder.addNode(grant.resourceExternalId(), NodeType.RESOURCE, grant.sensitivity(), grant.resourceLabel());
            builder.addEdge(nodeId, grant.resourceExternalId(), grant.edgeType());
        }
        builder.addEdge(principalId, nodeId, EdgeType.GRANTS);
        return analysis.sensitivity();
    }

    private PolicyAnalysis parsePolicyDocument(String document) {
        JsonNode root;
        try {
            root = objectMapper.readTree(document);
        } catch (JsonProcessingException ex) {
            throw new IllegalArgumentException("Invalid policy document JSON.");
        }
        if (root == null || !root.isObject()) {
            throw new IllegalArgumentException("Policy document must be a JSON object.");
        }
        Map<String, PolicyGrant> grants = new LinkedHashMap<>();
        Sensitivity overall = Sensitivity.LOW;
        for (JsonNode statement : statements(root)) {
            if (statement == null || !statement.isObject()) {
                continue;
            }
            if (!"Allow".equalsIgnoreCase(statement.path("Effect").asText())) {
                continue;
            }
            List<String> actions = stringValues(statement.get("Action"));
            if (actions.isEmpty()) {
                continue;
            }
            Sensitivity capability = Sensitivity.LOW;
            for (String action : actions) {
                capability = maxSensitivity(capability, classifyAction(action));
            }
            overall = maxSensitivity(overall, capability);
            EdgeType edgeType = edgeTypeFor(capability);
            List<String> resources = stringValues(statement.get("Resource"));
            if (resources.isEmpty()) {
                resources = List.of("*");
            }
            for (String resource : resources) {
                String trimmed = resource.trim();
                if (trimmed.isEmpty()) {
                    continue;
                }
                String resourceId = trimmed.equals("*")
                        ? ALL_RESOURCES_ID
                        : ConnectorIds.externalId("resource:" + trimmed);
                String label = trimmed.equals("*") ? ALL_RESOURCES_LABEL : ConnectorIds.label(trimmed, trimmed);
                PolicyGrant existing = grants.get(resourceId);
                if (existing == null || sensitivityRank(capability) > sensitivityRank(existing.sensitivity())) {
                    grants.put(resourceId, new PolicyGrant(resourceId, label, edgeType, capability));
                }
            }
        }
        return new PolicyAnalysis(overall, List.copyOf(grants.values()));
    }

    private static Sensitivity classifyAction(String rawAction) {
        String action = rawAction.trim().toLowerCase(Locale.ROOT);
        if (action.equals("*") || action.equals("*:*") || action.equals("iam:*")) {
            return Sensitivity.CRITICAL;
        }
        String operation = action.contains(":") ? action.substring(action.indexOf(':') + 1) : action;
        if (operation.equals("*")) {
            return Sensitivity.HIGH;
        }
        if (operation.startsWith("get") || operation.startsWith("list") || operation.startsWith("describe")
                || operation.startsWith("head") || operation.startsWith("query") || operation.startsWith("scan")
                || operation.startsWith("lookup") || operation.startsWith("view") || operation.startsWith("batchget")
                || operation.startsWith("read") || operation.contains("readonly")) {
            return Sensitivity.MEDIUM;
        }
        return Sensitivity.HIGH;
    }

    private static EdgeType edgeTypeFor(Sensitivity capability) {
        return switch (capability) {
            case CRITICAL -> EdgeType.CAN_ADMIN;
            case HIGH -> EdgeType.CAN_WRITE;
            case MEDIUM, LOW -> EdgeType.CAN_READ;
        };
    }

    private static PolicyAnalysis fallbackAnalysis(String policyName) {
        String lower = policyName == null ? "" : policyName.toLowerCase(Locale.ROOT);
        if (lower.equals("administratoraccess") || lower.contains("admin") || lower.contains("fullaccess")) {
            return new PolicyAnalysis(Sensitivity.CRITICAL, List.of(
                    new PolicyGrant(ALL_RESOURCES_ID, ALL_RESOURCES_LABEL, EdgeType.CAN_ADMIN, Sensitivity.CRITICAL)));
        }
        if (lower.contains("readonly") || lower.startsWith("read")) {
            return new PolicyAnalysis(Sensitivity.MEDIUM, List.of(
                    new PolicyGrant(ALL_RESOURCES_ID, ALL_RESOURCES_LABEL, EdgeType.CAN_READ, Sensitivity.MEDIUM)));
        }
        return new PolicyAnalysis(Sensitivity.HIGH, List.of());
    }

    // -------------------------------------------------------------------------
    // Role trust relationships
    // -------------------------------------------------------------------------

    private void addTrustEdges(ConnectorGraphBuilder builder, List<String> warnings, Role role,
                               String roleId, Map<String, String> principalIdByArn) {
        String raw = role.assumeRolePolicyDocument();
        if (raw == null || raw.isBlank()) {
            return;
        }
        JsonNode root;
        try {
            root = objectMapper.readTree(decodePolicyDocument(raw));
        } catch (JsonProcessingException | RuntimeException ex) {
            warnings.add("Could not parse trust policy for role '" + role.roleName() + "'; skipped.");
            return;
        }
        if (root == null || !root.isObject()) {
            return;
        }
        boolean wildcard = false;
        int unknown = 0;
        for (JsonNode statement : statements(root)) {
            if (statement == null || !statement.isObject()) {
                continue;
            }
            if (!"Allow".equalsIgnoreCase(statement.path("Effect").asText())) {
                continue;
            }
            if (!allowsAssumeRole(statement)) {
                continue;
            }
            JsonNode principalNode = statement.get("Principal");
            for (String principal : awsPrincipals(principalNode)) {
                if ("*".equals(principal)) {
                    wildcard = true;
                    continue;
                }
                String mapped = principalIdByArn.get(principal);
                if (mapped != null) {
                    builder.addEdge(mapped, roleId, EdgeType.ASSUMES);
                } else if (isUnmatchedIamPrincipal(principal)) {
                    unknown++;
                }
            }
        }
        if (wildcard) {
            warnings.add("Trust policy on role '" + role.roleName() + "' allows all principals (*); skipped.");
        }
        if (unknown > 0) {
            warnings.add("Skipped " + unknown + " trust principal(s) on role '" + role.roleName()
                    + "' that do not match an IAM user or role in this account.");
        }
    }

    private static boolean allowsAssumeRole(JsonNode statement) {
        for (String action : stringValues(statement.get("Action"))) {
            String normalized = action.trim().toLowerCase(Locale.ROOT);
            if (normalized.equals("*") || normalized.equals("sts:*") || normalized.equals("sts:assumerole")) {
                return true;
            }
        }
        return false;
    }

    private static List<String> awsPrincipals(JsonNode principalNode) {
        if (principalNode == null || principalNode.isNull()) {
            return List.of();
        }
        if (principalNode.isTextual()) {
            return List.of(principalNode.asText().trim());
        }
        if (principalNode.isObject()) {
            return stringValues(principalNode.get("AWS"));
        }
        return List.of();
    }

    private static boolean isUnmatchedIamPrincipal(String principal) {
        if (principal == null || principal.isBlank() || !principal.startsWith("arn:")) {
            return false;
        }
        if (principal.endsWith(":root")) {
            return false;
        }
        return principal.contains(":iam::");
    }

    // -------------------------------------------------------------------------
    // AWS API pagination helpers
    // -------------------------------------------------------------------------

    private List<User> listUsers(IamClient client) {
        return paginate(marker -> {
            ListUsersRequest.Builder request = ListUsersRequest.builder();
            if (marker != null) {
                request.marker(marker);
            }
            ListUsersResponse response = client.listUsers(request.build());
            return response == null
                    ? new Page<>(List.of(), false, null)
                    : new Page<>(safeList(response.users()), Boolean.TRUE.equals(response.isTruncated()), response.marker());
        });
    }

    private List<Group> listGroups(IamClient client) {
        return paginate(marker -> {
            ListGroupsRequest.Builder request = ListGroupsRequest.builder();
            if (marker != null) {
                request.marker(marker);
            }
            ListGroupsResponse response = client.listGroups(request.build());
            return response == null
                    ? new Page<>(List.of(), false, null)
                    : new Page<>(safeList(response.groups()), Boolean.TRUE.equals(response.isTruncated()), response.marker());
        });
    }

    private List<Role> listRoles(IamClient client) {
        return paginate(marker -> {
            ListRolesRequest.Builder request = ListRolesRequest.builder();
            if (marker != null) {
                request.marker(marker);
            }
            ListRolesResponse response = client.listRoles(request.build());
            return response == null
                    ? new Page<>(List.of(), false, null)
                    : new Page<>(safeList(response.roles()), Boolean.TRUE.equals(response.isTruncated()), response.marker());
        });
    }

    private List<Group> listGroupsForUser(IamClient client, String userName) {
        return paginate(marker -> {
            ListGroupsForUserRequest.Builder request = ListGroupsForUserRequest.builder().userName(userName);
            if (marker != null) {
                request.marker(marker);
            }
            ListGroupsForUserResponse response = client.listGroupsForUser(request.build());
            return response == null
                    ? new Page<>(List.of(), false, null)
                    : new Page<>(safeList(response.groups()), Boolean.TRUE.equals(response.isTruncated()), response.marker());
        });
    }

    private List<AttachedPolicy> listAttachedUserPolicies(IamClient client, String userName) {
        return paginate(marker -> {
            ListAttachedUserPoliciesRequest.Builder request = ListAttachedUserPoliciesRequest.builder().userName(userName);
            if (marker != null) {
                request.marker(marker);
            }
            ListAttachedUserPoliciesResponse response = client.listAttachedUserPolicies(request.build());
            return response == null
                    ? new Page<>(List.of(), false, null)
                    : new Page<>(safeList(response.attachedPolicies()), Boolean.TRUE.equals(response.isTruncated()), response.marker());
        });
    }

    private List<AttachedPolicy> listAttachedGroupPolicies(IamClient client, String groupName) {
        return paginate(marker -> {
            ListAttachedGroupPoliciesRequest.Builder request = ListAttachedGroupPoliciesRequest.builder().groupName(groupName);
            if (marker != null) {
                request.marker(marker);
            }
            ListAttachedGroupPoliciesResponse response = client.listAttachedGroupPolicies(request.build());
            return response == null
                    ? new Page<>(List.of(), false, null)
                    : new Page<>(safeList(response.attachedPolicies()), Boolean.TRUE.equals(response.isTruncated()), response.marker());
        });
    }

    private List<AttachedPolicy> listAttachedRolePolicies(IamClient client, String roleName) {
        return paginate(marker -> {
            ListAttachedRolePoliciesRequest.Builder request = ListAttachedRolePoliciesRequest.builder().roleName(roleName);
            if (marker != null) {
                request.marker(marker);
            }
            ListAttachedRolePoliciesResponse response = client.listAttachedRolePolicies(request.build());
            return response == null
                    ? new Page<>(List.of(), false, null)
                    : new Page<>(safeList(response.attachedPolicies()), Boolean.TRUE.equals(response.isTruncated()), response.marker());
        });
    }

    private List<String> listUserPolicies(IamClient client, String userName) {
        return paginate(marker -> {
            ListUserPoliciesRequest.Builder request = ListUserPoliciesRequest.builder().userName(userName);
            if (marker != null) {
                request.marker(marker);
            }
            ListUserPoliciesResponse response = client.listUserPolicies(request.build());
            return response == null
                    ? new Page<>(List.of(), false, null)
                    : new Page<>(safeList(response.policyNames()), Boolean.TRUE.equals(response.isTruncated()), response.marker());
        });
    }

    private List<String> listGroupPolicies(IamClient client, String groupName) {
        return paginate(marker -> {
            ListGroupPoliciesRequest.Builder request = ListGroupPoliciesRequest.builder().groupName(groupName);
            if (marker != null) {
                request.marker(marker);
            }
            ListGroupPoliciesResponse response = client.listGroupPolicies(request.build());
            return response == null
                    ? new Page<>(List.of(), false, null)
                    : new Page<>(safeList(response.policyNames()), Boolean.TRUE.equals(response.isTruncated()), response.marker());
        });
    }

    private List<String> listRolePolicies(IamClient client, String roleName) {
        return paginate(marker -> {
            ListRolePoliciesRequest.Builder request = ListRolePoliciesRequest.builder().roleName(roleName);
            if (marker != null) {
                request.marker(marker);
            }
            ListRolePoliciesResponse response = client.listRolePolicies(request.build());
            return response == null
                    ? new Page<>(List.of(), false, null)
                    : new Page<>(safeList(response.policyNames()), Boolean.TRUE.equals(response.isTruncated()), response.marker());
        });
    }

    private static <T> List<T> safeList(List<T> values) {
        return values == null ? List.of() : values;
    }

    private static <T> List<T> paginate(Function<String, Page<T>> fetchPage) {
        List<T> items = new ArrayList<>();
        Set<String> seenMarkers = new LinkedHashSet<>();
        String marker = null;
        do {
            Page<T> page = fetchPage.apply(marker);
            items.addAll(safeList(page.items()));
            marker = page.truncated() && page.marker() != null && !page.marker().isBlank()
                    ? page.marker()
                    : null;
            if (marker != null && !seenMarkers.add(marker)) {
                break;
            }
        } while (marker != null);
        return items;
    }

    // -------------------------------------------------------------------------
    // Shared helpers
    // -------------------------------------------------------------------------

    private static void upgradeNode(ConnectorGraphBuilder builder, String id, NodeType type,
                                    Sensitivity sensitivity, String label) {
        if (sensitivityRank(sensitivity) > sensitivityRank(Sensitivity.LOW)) {
            builder.addNode(id, type, sensitivity, label);
        }
    }

    private static String userId(String userName) {
        return ConnectorIds.externalId("user:" + userName);
    }

    private static String groupId(String groupName) {
        return ConnectorIds.externalId("group:" + groupName);
    }

    private static String roleId(String roleName) {
        return ConnectorIds.externalId("role:" + roleName);
    }

    private static String decodePolicyDocument(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
            return trimmed;
        }
        if (trimmed.contains("%")) {
            try {
                return URLDecoder.decode(trimmed, StandardCharsets.UTF_8);
            } catch (IllegalArgumentException ignored) {
                return trimmed;
            }
        }
        return trimmed;
    }

    private static List<JsonNode> statements(JsonNode root) {
        JsonNode statement = root.get("Statement");
        if (statement == null || statement.isNull()) {
            return List.of();
        }
        List<JsonNode> result = new ArrayList<>();
        if (statement.isArray()) {
            statement.forEach(result::add);
        } else if (statement.isObject()) {
            result.add(statement);
        }
        return result;
    }

    private static List<String> stringValues(JsonNode node) {
        if (node == null || node.isNull()) {
            return List.of();
        }
        List<String> values = new ArrayList<>();
        if (node.isTextual()) {
            values.add(node.asText());
        } else if (node.isArray()) {
            for (JsonNode item : node) {
                if (item != null && item.isTextual()) {
                    values.add(item.asText());
                }
            }
        }
        return values;
    }

    private static Sensitivity maxSensitivity(Sensitivity left, Sensitivity right) {
        return sensitivityRank(right) > sensitivityRank(left) ? right : left;
    }

    private static int sensitivityRank(Sensitivity sensitivity) {
        return switch (sensitivity) {
            case LOW -> 0;
            case MEDIUM -> 1;
            case HIGH -> 2;
            case CRITICAL -> 3;
        };
    }

    private static String lastPathSegment(String arn) {
        if (arn == null) {
            return "unknown";
        }
        int slash = arn.lastIndexOf('/');
        return slash >= 0 && slash < arn.length() - 1 ? arn.substring(slash + 1) : arn;
    }

    private static String describeAwsError(IamException ex) {
        AwsErrorDetails details = ex.awsErrorDetails();
        String code = details == null ? null : details.errorCode();
        if (code != null && !code.isBlank()) {
            return code;
        }
        return "HTTP " + ex.statusCode();
    }

    private static String safeSdkMessage(SdkException ex) {
        String message = ex.getMessage();
        if (message == null || message.isBlank()) {
            return ex.getClass().getSimpleName();
        }
        String singleLine = message.replaceAll("\\s+", " ").trim();
        return singleLine.length() > 180 ? singleLine.substring(0, 180) + "..." : singleLine;
    }

    private record Page<T>(List<T> items, boolean truncated, String marker) {
    }

    private record PolicyGrant(String resourceExternalId, String resourceLabel, EdgeType edgeType,
                               Sensitivity sensitivity) {
    }

    private record PolicyAnalysis(Sensitivity sensitivity, List<PolicyGrant> grants) {
    }
}
