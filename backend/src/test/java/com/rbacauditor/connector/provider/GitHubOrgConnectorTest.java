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
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class GitHubOrgConnectorTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void mapsMembersOwnersTeamsRepositoriesAndPermissions() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GitHubOrgConnector connector = new GitHubOrgConnector(() -> builder, objectMapper);

        server.expect(requestTo("https://api.github.com/orgs/acme/members?per_page=100&page=1"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer ghp_test_token"))
                .andExpect(header(HttpHeaders.ACCEPT, "application/vnd.github+json"))
                .andExpect(header("X-GitHub-Api-Version", "2022-11-28"))
                .andExpect(header(HttpHeaders.USER_AGENT, "rbac-graph-auditor"))
                .andRespond(withSuccess("[{\"login\":\"alice\"},{\"login\":\"bob\"},{\"login\":\"carol\"}]", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/orgs/acme/members?role=admin&per_page=100&page=1"))
                .andRespond(withSuccess("[{\"login\":\"alice\"}]", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/orgs/acme/teams?per_page=100&page=1"))
                .andRespond(withSuccess("""
                        [
                          {"slug":"platform","name":"Platform"},
                          {"slug":"ops","name":"Operations"}
                        ]
                        """, MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/orgs/acme/repos?type=all&per_page=100&page=1"))
                .andRespond(withSuccess("""
                        [
                          {"full_name":"acme/payments","private":true},
                          {"full_name":"acme/website","private":false}
                        ]
                        """, MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/orgs/acme/teams/ops/members?per_page=100&page=1"))
                .andRespond(withSuccess("[{\"login\":\"carol\"}]", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/orgs/acme/teams/ops/repos?per_page=100&page=1"))
                .andRespond(withSuccess("""
                        [
                          {"full_name":"acme/website","private":false,"permissions":{"admin":false,"maintain":false,"push":true,"triage":true,"pull":true}}
                        ]
                        """, MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/orgs/acme/teams/platform/members?per_page=100&page=1"))
                .andRespond(withSuccess("[{\"login\":\"bob\"}]", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/orgs/acme/teams/platform/repos?per_page=100&page=1"))
                .andRespond(withSuccess("""
                        [
                          {"full_name":"acme/payments","private":true,"permissions":{"admin":true,"maintain":true,"push":true,"triage":true,"pull":true}},
                          {"full_name":"acme/website","private":false,"permissions":{"admin":false,"maintain":false,"push":false,"triage":false,"pull":true}}
                        ]
                        """, MediaType.APPLICATION_JSON));

        ConnectorConfig config = ConnectorConfig.of(ConnectorType.GITHUB_ORG, Map.of(
                "organization", "acme",
                "token", "ghp_test_token"));

        GraphPayload payload = connector.fetchSnapshot(config);
        server.verify();

        assertThat(payload.warnings()).isEmpty();
        Map<String, GraphNodeData> nodes = byId(payload.nodes());
        assertThat(nodes.keySet()).containsExactlyInAnyOrder(
                "user:alice", "user:bob", "user:carol",
                "role:github:acme:owners",
                "group:github:acme/ops", "group:github:acme/platform",
                "resource:github:acme/payments", "resource:github:acme/website");
        assertThat(nodes.get("user:alice").nodeType()).isEqualTo(NodeType.USER);
        assertThat(nodes.get("user:alice").sensitivity()).isEqualTo(Sensitivity.LOW);
        assertThat(nodes.get("role:github:acme:owners").nodeType()).isEqualTo(NodeType.ROLE);
        assertThat(nodes.get("role:github:acme:owners").sensitivity()).isEqualTo(Sensitivity.CRITICAL);
        assertThat(nodes.get("group:github:acme/platform").nodeType()).isEqualTo(NodeType.GROUP);
        assertThat(nodes.get("group:github:acme/platform").label()).isEqualTo("Platform");
        // Private repo with a team admin grant is critical; public repo stays low.
        assertThat(nodes.get("resource:github:acme/payments").sensitivity()).isEqualTo(Sensitivity.CRITICAL);
        assertThat(nodes.get("resource:github:acme/payments").nodeType()).isEqualTo(NodeType.RESOURCE);
        assertThat(nodes.get("resource:github:acme/website").sensitivity()).isEqualTo(Sensitivity.LOW);

        assertThat(payload.edges()).containsExactlyInAnyOrder(
                edge("user:alice", "role:github:acme:owners", EdgeType.GRANTS),
                edge("role:github:acme:owners", "resource:github:acme/payments", EdgeType.CAN_ADMIN),
                edge("role:github:acme:owners", "resource:github:acme/website", EdgeType.CAN_ADMIN),
                edge("user:bob", "group:github:acme/platform", EdgeType.MEMBER_OF),
                edge("user:carol", "group:github:acme/ops", EdgeType.MEMBER_OF),
                edge("group:github:acme/platform", "resource:github:acme/payments", EdgeType.CAN_ADMIN),
                edge("group:github:acme/platform", "resource:github:acme/website", EdgeType.CAN_READ),
                edge("group:github:acme/ops", "resource:github:acme/website", EdgeType.CAN_WRITE));
    }

    @Test
    void paginatesUntilAShortPage() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GitHubOrgConnector connector = new GitHubOrgConnector(() -> builder, objectMapper);

        StringBuilder firstPage = new StringBuilder("[");
        for (int i = 0; i < 100; i++) {
            if (i > 0) {
                firstPage.append(',');
            }
            firstPage.append("{\"login\":\"user").append(i).append("\"}");
        }
        firstPage.append(']');

        server.expect(requestTo("https://api.github.com/orgs/acme/members?per_page=100&page=1"))
                .andRespond(withSuccess(firstPage.toString(), MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/orgs/acme/members?per_page=100&page=2"))
                .andRespond(withSuccess("[{\"login\":\"user100\"}]", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/orgs/acme/members?role=admin&per_page=100&page=1"))
                .andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/orgs/acme/teams?per_page=100&page=1"))
                .andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/orgs/acme/repos?type=all&per_page=100&page=1"))
                .andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));

        GraphPayload payload = connector.fetchSnapshot(config());
        server.verify();

        assertThat(payload.nodes()).hasSize(101);
        assertThat(byId(payload.nodes()).keySet()).contains("user:user0", "user:user99", "user:user100");
        assertThat(payload.edges()).isEmpty();
        assertThat(payload.warnings()).isEmpty();
    }

    @Test
    void mapsGitHubErrorsToBadGateway() {
        ConnectorConfig config = config();

        RestClient.Builder unauthorizedBuilder = RestClient.builder();
        MockRestServiceServer unauthorized = MockRestServiceServer.bindTo(unauthorizedBuilder).build();
        unauthorized.expect(requestTo("https://api.github.com/orgs/acme/members?per_page=100&page=1"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED));
        GitHubOrgConnector unauthorizedConnector = new GitHubOrgConnector(() -> unauthorizedBuilder, objectMapper);
        assertThatThrownBy(() -> unauthorizedConnector.fetchSnapshot(config))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.BAD_GATEWAY);
                    assertThat(ex.getMessage()).isEqualTo("GitHub rejected the access token (401 Unauthorized).");
                });
        unauthorized.verify();

        RestClient.Builder notFoundBuilder = RestClient.builder();
        MockRestServiceServer notFound = MockRestServiceServer.bindTo(notFoundBuilder).build();
        notFound.expect(requestTo("https://api.github.com/orgs/acme/members?per_page=100&page=1"))
                .andRespond(withStatus(HttpStatus.NOT_FOUND));
        GitHubOrgConnector notFoundConnector = new GitHubOrgConnector(() -> notFoundBuilder, objectMapper);
        assertThatThrownBy(() -> notFoundConnector.fetchSnapshot(config))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.BAD_GATEWAY);
                    assertThat(ex.getMessage()).contains("GitHub organization 'acme' was not found or the token lacks access");
                });
        notFound.verify();

        RestClient.Builder forbiddenBuilder = RestClient.builder();
        MockRestServiceServer forbidden = MockRestServiceServer.bindTo(forbiddenBuilder).build();
        forbidden.expect(requestTo("https://api.github.com/orgs/acme/members?per_page=100&page=1"))
                .andRespond(withStatus(HttpStatus.FORBIDDEN));
        GitHubOrgConnector forbiddenConnector = new GitHubOrgConnector(() -> forbiddenBuilder, objectMapper);
        assertThatThrownBy(() -> forbiddenConnector.fetchSnapshot(config))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.BAD_GATEWAY);
                    assertThat(ex.getMessage()).contains("403 Forbidden");
                });
        forbidden.verify();
    }

    @Test
    void rejectsEmptyOrganizationsAndInvalidConfigurationWithoutLeakingTokens() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GitHubOrgConnector connector = new GitHubOrgConnector(() -> builder, objectMapper);

        server.expect(requestTo("https://api.github.com/orgs/acme/members?per_page=100&page=1"))
                .andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/orgs/acme/members?role=admin&per_page=100&page=1"))
                .andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/orgs/acme/teams?per_page=100&page=1"))
                .andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/orgs/acme/repos?type=all&per_page=100&page=1"))
                .andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));
        assertThatThrownBy(() -> connector.fetchSnapshot(config()))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(ex.getMessage()).contains("returned no members, teams, or repositories");
                });
        server.verify();

        ConnectorConfig valid = ConnectorConfig.of(ConnectorType.GITHUB_ORG, Map.of(
                "organization", "acme",
                "token", "ghp_secret_token",
                "baseUrl", "https://ghe.example.com/api/v3/"));
        connector.validate(valid);
        assertThat(connector.publicSummary(valid))
                .containsEntry("organization", "acme")
                .containsEntry("baseUrl", "https://ghe.example.com/api/v3")
                .doesNotContainValue("ghp_secret_token");
        assertThat(connector.publicSummary(valid)).doesNotContainKey("token");

        assertThatThrownBy(() -> connector.validate(ConnectorConfig.of(ConnectorType.GITHUB_ORG,
                Map.of("organization", "acme"))))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("GitHub access token is required");
        assertThatThrownBy(() -> connector.validate(ConnectorConfig.of(ConnectorType.GITHUB_ORG,
                Map.of("organization", "-invalid", "token", "ghp_token"))))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("is not valid");
        assertThatThrownBy(() -> connector.validate(ConnectorConfig.of(ConnectorType.GITHUB_ORG,
                Map.of("organization", "acme", "token", "has whitespace"))))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("must not contain whitespace");
        assertThatThrownBy(() -> connector.validate(ConnectorConfig.of(ConnectorType.GITHUB_ORG,
                Map.of("organization", "acme", "token", "ghp_token", "baseUrl", "ftp://example.com"))))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("absolute http or https URL");
        assertThatThrownBy(() -> connector.validate(ConnectorConfig.of(ConnectorType.GITHUB_ORG,
                Map.of("organization", "acme", "token", "ghp_token", "baseUrl", "https://user:pass@example.com"))))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("must not contain embedded credentials");
        assertThatThrownBy(() -> connector.validate(ConnectorConfig.of(ConnectorType.GITHUB_ORG,
                Map.of("organization", "acme", "token", "ghp_token", "extra", "x"))))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("Unknown setting 'extra'");
    }

    private ConnectorConfig config() {
        return ConnectorConfig.of(ConnectorType.GITHUB_ORG, Map.of(
                "organization", "acme",
                "token", "ghp_test_token"));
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
