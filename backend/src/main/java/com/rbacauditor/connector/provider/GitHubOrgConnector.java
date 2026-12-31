package com.rbacauditor.connector.provider;

import com.rbacauditor.connector.domain.ConnectorConfig;
import com.rbacauditor.connector.domain.ConnectorType;
import com.rbacauditor.connector.domain.GraphPayload;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.rbacauditor.common.ApiException;
import com.rbacauditor.graph.EdgeType;
import com.rbacauditor.graph.NodeType;
import com.rbacauditor.graph.Sensitivity;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import java.net.URI;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * Pulls GitHub organization members, owners, teams, team memberships, team repository
 * permissions, and repositories through the REST API:
 *
 * <ul>
 *   <li>org members, owners, and team members → {@code user:<login>} nodes</li>
 *   <li>teams → {@code group:github:<org>/<slug>} with user {@code MEMBER_OF} edges</li>
 *   <li>org owners → {@code role:github:<org>:owners} (CRITICAL) with {@code GRANTS} edges,
 *       and {@code CAN_ADMIN} edges to every repository</li>
 *   <li>team repository permissions → {@code CAN_ADMIN}, {@code CAN_WRITE}, or {@code CAN_READ}
 *       edges to {@code resource:github:<owner>/<repo>} nodes</li>
 * </ul>
 *
 * <p>Repository sensitivity is {@code CRITICAL} for a private repository with at least one
 * team admin grant, {@code HIGH} for other private repositories, and {@code LOW} for public
 * repositories.</p>
 */
@Component
public class GitHubOrgConnector implements SnapshotConnector {

    private static final String DEFAULT_BASE_URL = "https://api.github.com";
    private static final int PER_PAGE = 100;
    private static final int MAX_PAGES = 20;
    private static final Pattern ORGANIZATION_PATTERN =
            Pattern.compile("^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$");

    private final Supplier<RestClient.Builder> restClientBuilderSupplier;
    private final ObjectMapper objectMapper;

    @Autowired
    public GitHubOrgConnector(ObjectProvider<RestClient.Builder> builderProvider, ObjectMapper objectMapper) {
        this(builderProvider::getObject, objectMapper);
    }

    GitHubOrgConnector(Supplier<RestClient.Builder> restClientBuilderSupplier, ObjectMapper objectMapper) {
        this.restClientBuilderSupplier = restClientBuilderSupplier;
        this.objectMapper = objectMapper;
    }

    @Override
    public ConnectorType type() {
        return ConnectorType.GITHUB_ORG;
    }

    @Override
    public void validate(ConnectorConfig config) {
        config.allowOnly("organization", "token", "baseUrl");
        String organization = config.requireText("organization", "GitHub organization is required.");
        if (!ORGANIZATION_PATTERN.matcher(organization).matches()) {
            throw ApiException.badRequest("GitHub organization '" + ConnectorIds.label(organization, organization)
                    + "' is not valid. Use the organization login (letters, digits, hyphens; max 39 characters).");
        }
        String token = config.requireText("token", "GitHub access token is required.");
        if (token.length() > 512) {
            throw ApiException.badRequest("GitHub access token is too long.");
        }
        if (token.chars().anyMatch(Character::isWhitespace)) {
            throw ApiException.badRequest("GitHub access token must not contain whitespace.");
        }
        normalizeBaseUrl(config.optionalText("baseUrl"));
    }

    @Override
    public Map<String, Object> publicSummary(ConnectorConfig config) {
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("organization", config.optionalText("organization"));
        String baseUrl = config.optionalText("baseUrl");
        summary.put("baseUrl", baseUrl == null ? DEFAULT_BASE_URL : normalizeBaseUrl(baseUrl));
        return summary;
    }

    @Override
    public GraphPayload fetchSnapshot(ConnectorConfig config) {
        validate(config);
        String organization = config.optionalText("organization");
        String token = config.optionalText("token");
        String baseUrl = normalizeBaseUrl(config.optionalText("baseUrl"));
        RestClient client = restClientBuilderSupplier.get()
                .baseUrl(baseUrl)
                .defaultHeader(HttpHeaders.ACCEPT, "application/vnd.github+json")
                .defaultHeader("X-GitHub-Api-Version", "2022-11-28")
                .defaultHeader(HttpHeaders.USER_AGENT, "rbac-graph-auditor")
                .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .build();

        List<String> warnings = new ArrayList<>();
        try {
            List<GitHubMember> members = getPages(client,
                    "/orgs/" + organization + "/members",
                    "/orgs/{org}/members?per_page=100&page={page}",
                    GitHubMember[].class, warnings, organization);
            List<GitHubMember> owners = getPages(client,
                    "/orgs/" + organization + "/members?role=admin",
                    "/orgs/{org}/members?role=admin&per_page=100&page={page}",
                    GitHubMember[].class, warnings, organization);
            List<GitHubTeam> teams = new ArrayList<>(getPages(client,
                    "/orgs/" + organization + "/teams",
                    "/orgs/{org}/teams?per_page=100&page={page}",
                    GitHubTeam[].class, warnings, organization));
            teams.removeIf(team -> team == null || team.slug() == null || team.slug().isBlank());
            teams.sort(Comparator.comparing(GitHubTeam::slug, String.CASE_INSENSITIVE_ORDER));
            List<GitHubRepo> repos = getPages(client,
                    "/orgs/" + organization + "/repos",
                    "/orgs/{org}/repos?type=all&per_page=100&page={page}",
                    GitHubRepo[].class, warnings, organization);

            Map<String, List<GitHubMember>> teamMembers = new LinkedHashMap<>();
            Map<String, List<GitHubRepo>> teamRepos = new LinkedHashMap<>();
            for (GitHubTeam team : teams) {
                teamMembers.put(team.slug(), getPages(client,
                        "/orgs/" + organization + "/teams/" + team.slug() + "/members",
                        "/orgs/{org}/teams/{slug}/members?per_page=100&page={page}",
                        GitHubMember[].class, warnings, organization, team.slug()));
                teamRepos.put(team.slug(), getPages(client,
                        "/orgs/" + organization + "/teams/" + team.slug() + "/repos",
                        "/orgs/{org}/teams/{slug}/repos?per_page=100&page={page}",
                        GitHubRepo[].class, warnings, organization, team.slug()));
            }

            if (members.isEmpty() && owners.isEmpty() && teams.isEmpty() && repos.isEmpty()) {
                throw ApiException.badRequest(
                        "GitHub organization '" + organization + "' returned no members, teams, or repositories.");
            }
            return buildPayload(organization, members, owners, teams, teamMembers, teamRepos, repos, warnings);
        } catch (RestClientResponseException ex) {
            throw ApiException.badGateway(githubErrorMessage(organization, ex));
        } catch (RestClientException ex) {
            throw ApiException.badGateway("GitHub API request failed: " + safeRestMessage(ex));
        }
    }

    private GraphPayload buildPayload(String organization,
                                      List<GitHubMember> members,
                                      List<GitHubMember> owners,
                                      List<GitHubTeam> teams,
                                      Map<String, List<GitHubMember>> teamMembers,
                                      Map<String, List<GitHubRepo>> teamRepos,
                                      List<GitHubRepo> repos,
                                      List<String> warnings) {
        ConnectorGraphBuilder builder = new ConnectorGraphBuilder();
        Map<String, String> userNodeIdByLogin = new HashMap<>();

        for (GitHubMember member : members) {
            addUser(builder, userNodeIdByLogin, member);
        }
        for (GitHubMember owner : owners) {
            addUser(builder, userNodeIdByLogin, owner);
        }
        for (List<GitHubMember> list : teamMembers.values()) {
            for (GitHubMember member : list) {
                addUser(builder, userNodeIdByLogin, member);
            }
        }

        Map<String, RepoMeta> repoMetaByFullName = new LinkedHashMap<>();
        Map<String, String> repoKeyByFullName = new HashMap<>();
        for (GitHubRepo repo : repos) {
            registerRepo(repoMetaByFullName, repoKeyByFullName, repo);
        }
        for (List<GitHubRepo> list : teamRepos.values()) {
            for (GitHubRepo repo : list) {
                registerRepo(repoMetaByFullName, repoKeyByFullName, repo);
            }
        }

        Set<String> adminGrantedRepoKeys = new HashSet<>();
        for (List<GitHubRepo> list : teamRepos.values()) {
            for (GitHubRepo repo : list) {
                if (repo != null && repo.fullName() != null && repo.permissions() != null
                        && Boolean.TRUE.equals(repo.permissions().admin())) {
                    adminGrantedRepoKeys.add(repoKeyByFullName.get(repo.fullName().trim().toLowerCase(Locale.ROOT)));
                }
            }
        }

        for (Map.Entry<String, RepoMeta> entry : repoMetaByFullName.entrySet()) {
            RepoMeta repo = entry.getValue();
            Sensitivity sensitivity;
            if (!repo.privateRepo()) {
                sensitivity = Sensitivity.LOW;
            } else if (adminGrantedRepoKeys.contains(entry.getKey())) {
                sensitivity = Sensitivity.CRITICAL;
            } else {
                sensitivity = Sensitivity.HIGH;
            }
            builder.addNode(repoNodeId(repo.fullName()), NodeType.RESOURCE, sensitivity, repo.fullName());
        }

        if (!owners.isEmpty()) {
            String ownersRoleId = ConnectorIds.externalId("role:github:" + organization + ":owners");
            builder.addNode(ownersRoleId, NodeType.ROLE, Sensitivity.CRITICAL, organization + " organization owners");
            for (GitHubMember owner : owners) {
                String userId = lookupUserNodeId(userNodeIdByLogin, owner.login());
                if (userId != null) {
                    builder.addEdge(userId, ownersRoleId, EdgeType.GRANTS);
                }
            }
            for (RepoMeta repo : repoMetaByFullName.values()) {
                builder.addEdge(ownersRoleId, repoNodeId(repo.fullName()), EdgeType.CAN_ADMIN);
            }
        }

        for (GitHubTeam team : teams) {
            String groupId = ConnectorIds.externalId("group:github:" + organization + "/" + team.slug());
            String teamLabel = team.name() == null || team.name().isBlank() ? team.slug() : team.name();
            builder.addNode(groupId, NodeType.GROUP, Sensitivity.LOW, teamLabel);
            for (GitHubMember member : teamMembers.getOrDefault(team.slug(), List.of())) {
                String userId = lookupUserNodeId(userNodeIdByLogin, member.login());
                if (userId != null) {
                    builder.addEdge(userId, groupId, EdgeType.MEMBER_OF);
                }
            }
            for (GitHubRepo repo : teamRepos.getOrDefault(team.slug(), List.of())) {
                if (repo == null || repo.fullName() == null || repo.fullName().isBlank()) {
                    continue;
                }
                EdgeType edgeType = permissionEdge(repo.permissions());
                if (edgeType == null) {
                    continue;
                }
                String repoId = repoNodeId(repo.fullName());
                if (!builder.hasNode(repoId)) {
                    builder.addNode(repoId, NodeType.RESOURCE,
                            repo.privateRepo() ? Sensitivity.HIGH : Sensitivity.LOW, repo.fullName());
                }
                builder.addEdge(groupId, repoId, edgeType);
            }
        }

        return builder.build(warnings);
    }

    private static void addUser(ConnectorGraphBuilder builder, Map<String, String> userNodeIdByLogin,
                                GitHubMember member) {
        if (member == null || member.login() == null || member.login().isBlank()) {
            return;
        }
        String login = member.login().trim();
        String key = login.toLowerCase(Locale.ROOT);
        if (userNodeIdByLogin.containsKey(key)) {
            return;
        }
        String nodeId = ConnectorIds.externalId("user:" + login);
        userNodeIdByLogin.put(key, nodeId);
        builder.addNode(nodeId, NodeType.USER, Sensitivity.LOW, login);
    }

    private static String lookupUserNodeId(Map<String, String> userNodeIdByLogin, String login) {
        if (login == null || login.isBlank()) {
            return null;
        }
        return userNodeIdByLogin.get(login.trim().toLowerCase(Locale.ROOT));
    }

    private static void registerRepo(Map<String, RepoMeta> repoMetaByFullName,
                                     Map<String, String> repoKeyByFullName, GitHubRepo repo) {
        if (repo == null || repo.fullName() == null || repo.fullName().isBlank()) {
            return;
        }
        String fullName = repo.fullName().trim();
        String key = fullName.toLowerCase(Locale.ROOT);
        repoKeyByFullName.put(key, key);
        repoMetaByFullName.putIfAbsent(key, new RepoMeta(fullName, repo.privateRepo()));
    }

    private static EdgeType permissionEdge(GitHubPermissions permissions) {
        if (permissions == null) {
            return null;
        }
        if (Boolean.TRUE.equals(permissions.admin())) {
            return EdgeType.CAN_ADMIN;
        }
        if (Boolean.TRUE.equals(permissions.maintain()) || Boolean.TRUE.equals(permissions.push())) {
            return EdgeType.CAN_WRITE;
        }
        if (Boolean.TRUE.equals(permissions.triage()) || Boolean.TRUE.equals(permissions.pull())) {
            return EdgeType.CAN_READ;
        }
        return null;
    }

    private static String repoNodeId(String fullName) {
        return ConnectorIds.externalId("resource:github:" + fullName.trim());
    }

    private static String normalizeBaseUrl(String raw) {
        if (raw == null || raw.isBlank()) {
            return DEFAULT_BASE_URL;
        }
        String trimmed = raw.trim();
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        if (trimmed.length() > 300) {
            throw ApiException.badRequest("GitHub API base URL is too long.");
        }
        URI uri;
        try {
            uri = URI.create(trimmed);
        } catch (IllegalArgumentException ex) {
            throw ApiException.badRequest("GitHub API base URL is not a valid URL.");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!uri.isAbsolute() || uri.getHost() == null || (!scheme.equals("http") && !scheme.equals("https"))) {
            throw ApiException.badRequest("GitHub API base URL must be an absolute http or https URL.");
        }
        if (uri.getRawQuery() != null || uri.getRawFragment() != null) {
            throw ApiException.badRequest("GitHub API base URL must not contain a query string or fragment.");
        }
        if (uri.getUserInfo() != null) {
            throw ApiException.badRequest("GitHub API base URL must not contain embedded credentials.");
        }
        return trimmed;
    }

    private <T> List<T> getPages(RestClient client, String description, String uriTemplate,
                                 Class<T[]> responseType, List<String> warnings, Object... baseVariables) {
        List<T> items = new ArrayList<>();
        for (int page = 1; page <= MAX_PAGES; page++) {
            Object[] variables = Arrays.copyOf(baseVariables, baseVariables.length + 1);
            variables[baseVariables.length] = page;
            T[] batch = client.get()
                    .uri(uriTemplate, variables)
                    .retrieve()
                    .body(responseType);
            if (batch == null || batch.length == 0) {
                return items;
            }
            items.addAll(Arrays.asList(batch));
            if (batch.length < PER_PAGE) {
                return items;
            }
            if (page == MAX_PAGES) {
                warnings.add("GitHub results for " + description + " were truncated at "
                        + (MAX_PAGES * PER_PAGE) + " items.");
            }
        }
        return items;
    }

    private static String githubErrorMessage(String organization, RestClientResponseException ex) {
        int status = ex.getStatusCode().value();
        return switch (status) {
            case 401 -> "GitHub rejected the access token (401 Unauthorized).";
            case 403 -> "GitHub denied the request or the API rate limit was exceeded (403 Forbidden).";
            case 404 -> "GitHub organization '" + organization
                    + "' was not found or the token lacks access (404 Not Found).";
            default -> "GitHub API request failed with HTTP " + status + ".";
        };
    }

    private static String safeRestMessage(RestClientException ex) {
        String message = ex.getMessage();
        if (message == null || message.isBlank()) {
            return "network or protocol error.";
        }
        String singleLine = message.replaceAll("\\s+", " ").trim();
        return singleLine.length() > 160 ? singleLine.substring(0, 160) + "..." : singleLine;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GitHubMember(String login) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GitHubTeam(String slug, String name) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GitHubPermissions(Boolean admin, Boolean maintain, Boolean push, Boolean triage, Boolean pull) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record GitHubRepo(
            @JsonProperty("full_name") String fullName,
            String name,
            @JsonProperty("private") boolean privateRepo,
            GitHubPermissions permissions
    ) {
    }

    private record RepoMeta(String fullName, boolean privateRepo) {
    }
}
