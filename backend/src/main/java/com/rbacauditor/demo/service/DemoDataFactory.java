package com.rbacauditor.demo.service;

import com.rbacauditor.graph.EdgeType;
import com.rbacauditor.graph.GraphEdgeData;
import com.rbacauditor.graph.GraphNodeData;
import com.rbacauditor.graph.NodeType;
import com.rbacauditor.graph.Sensitivity;
import com.rbacauditor.ingest.ParsedPolicy;
import com.rbacauditor.ingest.PolicyGraphAssembler;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * A deterministic 60-node enterprise IAM export for "Northwind Logistics".
 *
 * <p>Two snapshots are generated to exercise drift analysis:</p>
 * <ul>
 *   <li><b>baseline</b>: contains a circular inheritance loop between {@code role:staging_ops}
 *       and {@code role:deployer}, and no path to the break-glass IAM chain or billing write role.</li>
 *   <li><b>post-change</b>: removes the circular edge, adds direct QA access to the deployer role,
 *       lets the deployer assume the break-glass policy, and lets billing-read assume billing-write.</li>
 * </ul>
 */
@Component
public class DemoDataFactory {

    public static final String WORKSPACE_NAME = "Northwind Logistics · Cloud IAM";
    public static final long BASELINE_AGE_DAYS = 7;

    public record DemoDataset(ParsedPolicy baseline, ParsedPolicy current) {
    }

    public DemoDataset create() {
        List<GraphNodeData> nodes = nodes();
        List<GraphEdgeData> currentEdges = currentEdges();
        List<GraphEdgeData> baselineEdges = new ArrayList<>(currentEdges);

        // Removed in the post-change snapshot: resolves the cycle between staging_ops and deployer.
        GraphEdgeData circularEdge = e("role:staging_ops", "role:deployer", EdgeType.ASSUMES);
        // Added in the post-change snapshot.
        GraphEdgeData qaDeployer = e("group:qa", "role:deployer", EdgeType.MEMBER_OF);
        GraphEdgeData deployerBreakGlass = e("role:deployer", "policy:BreakGlass", EdgeType.GRANTS);
        GraphEdgeData billingAssumeWrite = e("role:billing_read", "role:billing_write", EdgeType.ASSUMES);

        baselineEdges.remove(qaDeployer);
        baselineEdges.remove(deployerBreakGlass);
        baselineEdges.remove(billingAssumeWrite);
        baselineEdges.add(circularEdge);

        ParsedPolicy baseline = PolicyGraphAssembler.assemble(nodes, baselineEdges, List.of());
        ParsedPolicy current = PolicyGraphAssembler.assemble(nodes, currentEdges, List.of());
        if (!baseline.warnings().isEmpty() || !current.warnings().isEmpty()) {
            throw new IllegalStateException("Demo dataset references undeclared nodes: " + baseline.warnings() + " " + current.warnings());
        }
        return new DemoDataset(baseline, current);
    }

    private List<GraphNodeData> nodes() {
        List<GraphNodeData> nodes = new ArrayList<>();

        // Identities (14)
        nodes.add(new GraphNodeData("user:intern_maya", NodeType.USER, Sensitivity.LOW, "Maya Chen"));
        nodes.add(new GraphNodeData("user:intern_liam", NodeType.USER, Sensitivity.LOW, "Liam Patel"));
        nodes.add(new GraphNodeData("user:support_agent_ava", NodeType.USER, Sensitivity.LOW, "Ava Brooks"));
        nodes.add(new GraphNodeData("user:support_agent_noah", NodeType.USER, Sensitivity.LOW, "Noah Kim"));
        nodes.add(new GraphNodeData("user:contractor_raj", NodeType.USER, Sensitivity.LOW, "Raj Malhotra"));
        nodes.add(new GraphNodeData("user:dev_elena", NodeType.USER, Sensitivity.LOW, "Elena Garcia"));
        nodes.add(new GraphNodeData("user:dev_marcus", NodeType.USER, Sensitivity.LOW, "Marcus Johnson"));
        nodes.add(new GraphNodeData("user:dev_priya", NodeType.USER, Sensitivity.LOW, "Priya Nair"));
        nodes.add(new GraphNodeData("user:qa_tom", NodeType.USER, Sensitivity.LOW, "Tom Becker"));
        nodes.add(new GraphNodeData("user:finance_sophie", NodeType.USER, Sensitivity.LOW, "Sophie Laurent"));
        nodes.add(new GraphNodeData("user:finance_daniel", NodeType.USER, Sensitivity.LOW, "Daniel Okafor"));
        nodes.add(new GraphNodeData("user:sec_omar", NodeType.USER, Sensitivity.LOW, "Omar Haddad"));
        nodes.add(new GraphNodeData("user:sre_jules", NodeType.USER, Sensitivity.LOW, "Jules Moreau"));
        nodes.add(new GraphNodeData("user:data_iris", NodeType.USER, Sensitivity.LOW, "Iris Wang"));

        // Groups (8)
        nodes.add(new GraphNodeData("group:interns", NodeType.GROUP, Sensitivity.LOW, "Interns"));
        nodes.add(new GraphNodeData("group:support", NodeType.GROUP, Sensitivity.LOW, "Support Desk"));
        nodes.add(new GraphNodeData("group:qa", NodeType.GROUP, Sensitivity.LOW, "Quality Assurance"));
        nodes.add(new GraphNodeData("group:engineering", NodeType.GROUP, Sensitivity.LOW, "Engineering"));
        nodes.add(new GraphNodeData("group:devops", NodeType.GROUP, Sensitivity.LOW, "DevOps & Platform"));
        nodes.add(new GraphNodeData("group:finance", NodeType.GROUP, Sensitivity.LOW, "Finance"));
        nodes.add(new GraphNodeData("group:contractors", NodeType.GROUP, Sensitivity.LOW, "External Contractors"));
        nodes.add(new GraphNodeData("group:security", NodeType.GROUP, Sensitivity.LOW, "Security"));

        // Roles (11)
        nodes.add(new GraphNodeData("role:staging_ops", NodeType.ROLE, Sensitivity.MEDIUM, "Staging Operations"));
        nodes.add(new GraphNodeData("role:prod_readonly", NodeType.ROLE, Sensitivity.LOW, "Production Read-Only"));
        nodes.add(new GraphNodeData("role:deployer", NodeType.ROLE, Sensitivity.HIGH, "Release Deployer"));
        nodes.add(new GraphNodeData("role:prod_db_admin", NodeType.ROLE, Sensitivity.CRITICAL, "Production DB Admin"));
        nodes.add(new GraphNodeData("role:billing_read", NodeType.ROLE, Sensitivity.LOW, "Billing Read"));
        nodes.add(new GraphNodeData("role:billing_write", NodeType.ROLE, Sensitivity.CRITICAL, "Billing Write"));
        nodes.add(new GraphNodeData("role:iam_admin", NodeType.ROLE, Sensitivity.CRITICAL, "IAM Administrator"));
        nodes.add(new GraphNodeData("role:secret_reader", NodeType.ROLE, Sensitivity.HIGH, "Secret Reader"));
        nodes.add(new GraphNodeData("role:data_pipeline_operator", NodeType.ROLE, Sensitivity.HIGH, "Data Pipeline Operator"));
        nodes.add(new GraphNodeData("role:customer_support_agent", NodeType.ROLE, Sensitivity.LOW, "Customer Support Agent"));
        nodes.add(new GraphNodeData("role:audit_reviewer", NodeType.ROLE, Sensitivity.LOW, "Audit Reviewer"));

        // Policies (11)
        nodes.add(new GraphNodeData("policy:AssumeRole", NodeType.POLICY, Sensitivity.MEDIUM, "Assume Prod DB Admin"));
        nodes.add(new GraphNodeData("policy:ReadOnlyAccess", NodeType.POLICY, Sensitivity.LOW, "Read-Only Access"));
        nodes.add(new GraphNodeData("policy:DatabaseAdmin", NodeType.POLICY, Sensitivity.CRITICAL, "Database Admin"));
        nodes.add(new GraphNodeData("policy:BillingRead", NodeType.POLICY, Sensitivity.MEDIUM, "Billing Read"));
        nodes.add(new GraphNodeData("policy:BillingWrite", NodeType.POLICY, Sensitivity.CRITICAL, "Billing Write"));
        nodes.add(new GraphNodeData("policy:IAMFullAccess", NodeType.POLICY, Sensitivity.CRITICAL, "IAM Full Access"));
        nodes.add(new GraphNodeData("policy:SecretsRead", NodeType.POLICY, Sensitivity.HIGH, "Secrets Read"));
        nodes.add(new GraphNodeData("policy:DeployPipeline", NodeType.POLICY, Sensitivity.MEDIUM, "Deploy Pipeline"));
        nodes.add(new GraphNodeData("policy:SupportTickets", NodeType.POLICY, Sensitivity.LOW, "Support Tickets"));
        nodes.add(new GraphNodeData("policy:AuditAccess", NodeType.POLICY, Sensitivity.MEDIUM, "Audit Access"));
        nodes.add(new GraphNodeData("policy:BreakGlass", NodeType.POLICY, Sensitivity.CRITICAL, "Break-Glass Assume"));

        // Resources (16)
        nodes.add(new GraphNodeData("resource:prod_db", NodeType.RESOURCE, Sensitivity.CRITICAL, "Production Database"));
        nodes.add(new GraphNodeData("resource:backup_vault", NodeType.RESOURCE, Sensitivity.CRITICAL, "Backup Vault"));
        nodes.add(new GraphNodeData("resource:customer_pii", NodeType.RESOURCE, Sensitivity.CRITICAL, "Customer PII Store"));
        nodes.add(new GraphNodeData("resource:kms_keys", NodeType.RESOURCE, Sensitivity.CRITICAL, "KMS Keys"));
        nodes.add(new GraphNodeData("resource:iam_core", NodeType.RESOURCE, Sensitivity.CRITICAL, "IAM Core"));
        nodes.add(new GraphNodeData("resource:prod_secrets", NodeType.RESOURCE, Sensitivity.HIGH, "Production Secrets"));
        nodes.add(new GraphNodeData("resource:ci_cd_pipeline", NodeType.RESOURCE, Sensitivity.HIGH, "CI/CD Pipeline"));
        nodes.add(new GraphNodeData("resource:analytics_warehouse", NodeType.RESOURCE, Sensitivity.HIGH, "Analytics Warehouse"));
        nodes.add(new GraphNodeData("resource:audit_logs", NodeType.RESOURCE, Sensitivity.HIGH, "Audit Logs"));
        nodes.add(new GraphNodeData("resource:hr_records", NodeType.RESOURCE, Sensitivity.HIGH, "HR Records"));
        nodes.add(new GraphNodeData("resource:billing_ledger", NodeType.RESOURCE, Sensitivity.HIGH, "Billing Ledger"));
        nodes.add(new GraphNodeData("resource:payment_gateway", NodeType.RESOURCE, Sensitivity.HIGH, "Payment Gateway"));
        nodes.add(new GraphNodeData("resource:staging_cluster", NodeType.RESOURCE, Sensitivity.MEDIUM, "Staging Cluster"));
        nodes.add(new GraphNodeData("resource:support_tickets", NodeType.RESOURCE, Sensitivity.LOW, "Support Tickets"));
        nodes.add(new GraphNodeData("resource:feature_flags", NodeType.RESOURCE, Sensitivity.LOW, "Feature Flags"));
        nodes.add(new GraphNodeData("resource:cdn_bucket", NodeType.RESOURCE, Sensitivity.LOW, "CDN Bucket"));

        return nodes;
    }

    /**
     * Edge list for the post-change snapshot. Membership edges, role assumptions, policy
     * attachments, and resource grants are interleaved to cover every node and edge type.
     */
    private List<GraphEdgeData> currentEdges() {
        List<GraphEdgeData> edges = new ArrayList<>();

        // Identity -> group memberships
        edges.add(e("user:intern_maya", "group:interns", EdgeType.MEMBER_OF));
        edges.add(e("user:intern_liam", "group:interns", EdgeType.MEMBER_OF));
        edges.add(e("user:support_agent_ava", "group:support", EdgeType.MEMBER_OF));
        edges.add(e("user:support_agent_noah", "group:support", EdgeType.MEMBER_OF));
        edges.add(e("user:contractor_raj", "group:contractors", EdgeType.MEMBER_OF));
        edges.add(e("user:dev_elena", "group:engineering", EdgeType.MEMBER_OF));
        edges.add(e("user:dev_marcus", "group:engineering", EdgeType.MEMBER_OF));
        edges.add(e("user:dev_priya", "group:engineering", EdgeType.MEMBER_OF));
        edges.add(e("user:qa_tom", "group:qa", EdgeType.MEMBER_OF));
        edges.add(e("user:finance_sophie", "group:finance", EdgeType.MEMBER_OF));
        edges.add(e("user:finance_daniel", "group:finance", EdgeType.MEMBER_OF));
        edges.add(e("user:sec_omar", "group:security", EdgeType.MEMBER_OF));
        edges.add(e("user:sre_jules", "group:devops", EdgeType.MEMBER_OF));
        edges.add(e("user:data_iris", "group:engineering", EdgeType.MEMBER_OF));

        // Nested groups and group -> role assignments
        edges.add(e("group:interns", "group:qa", EdgeType.MEMBER_OF));
        edges.add(e("group:contractors", "group:engineering", EdgeType.MEMBER_OF));
        edges.add(e("group:qa", "role:staging_ops", EdgeType.MEMBER_OF));
        edges.add(e("group:qa", "role:deployer", EdgeType.MEMBER_OF)); // Added in post-change
        edges.add(e("group:support", "role:customer_support_agent", EdgeType.MEMBER_OF));
        edges.add(e("group:support", "role:prod_readonly", EdgeType.MEMBER_OF));
        edges.add(e("group:engineering", "role:prod_readonly", EdgeType.MEMBER_OF));
        edges.add(e("group:engineering", "role:deployer", EdgeType.MEMBER_OF));
        edges.add(e("group:engineering", "role:data_pipeline_operator", EdgeType.MEMBER_OF));
        edges.add(e("group:devops", "role:deployer", EdgeType.MEMBER_OF));
        edges.add(e("group:devops", "role:secret_reader", EdgeType.MEMBER_OF));
        edges.add(e("group:finance", "role:billing_read", EdgeType.MEMBER_OF));
        edges.add(e("group:security", "role:audit_reviewer", EdgeType.MEMBER_OF));
        edges.add(e("group:security", "role:prod_readonly", EdgeType.MEMBER_OF));

        // Role assumptions and policy attachments
        edges.add(e("role:staging_ops", "role:prod_readonly", EdgeType.ASSUMES));
        edges.add(e("role:staging_ops", "policy:AssumeRole", EdgeType.GRANTS));
        edges.add(e("role:deployer", "role:staging_ops", EdgeType.ASSUMES));
        edges.add(e("role:deployer", "role:secret_reader", EdgeType.ASSUMES));
        edges.add(e("role:deployer", "policy:DeployPipeline", EdgeType.GRANTS));
        edges.add(e("role:deployer", "policy:BreakGlass", EdgeType.GRANTS)); // Added in post-change
        edges.add(e("role:prod_db_admin", "policy:DatabaseAdmin", EdgeType.GRANTS));
        edges.add(e("role:billing_read", "policy:BillingRead", EdgeType.GRANTS));
        edges.add(e("role:billing_read", "role:billing_write", EdgeType.ASSUMES)); // Added in post-change
        edges.add(e("role:billing_write", "policy:BillingWrite", EdgeType.GRANTS));
        edges.add(e("role:iam_admin", "policy:IAMFullAccess", EdgeType.GRANTS));
        edges.add(e("role:secret_reader", "policy:SecretsRead", EdgeType.GRANTS));
        edges.add(e("role:data_pipeline_operator", "policy:DeployPipeline", EdgeType.GRANTS));
        edges.add(e("role:customer_support_agent", "policy:SupportTickets", EdgeType.GRANTS));
        edges.add(e("role:audit_reviewer", "policy:AuditAccess", EdgeType.GRANTS));
        edges.add(e("role:prod_readonly", "policy:ReadOnlyAccess", EdgeType.GRANTS));

        // Policy -> role assumptions
        edges.add(e("policy:AssumeRole", "role:prod_db_admin", EdgeType.ASSUMES));
        edges.add(e("policy:BreakGlass", "role:iam_admin", EdgeType.ASSUMES));

        // Policy -> resource grants
        edges.add(e("policy:DatabaseAdmin", "resource:prod_db", EdgeType.CAN_ADMIN));
        edges.add(e("policy:DatabaseAdmin", "resource:backup_vault", EdgeType.CAN_ADMIN));
        edges.add(e("policy:DatabaseAdmin", "resource:customer_pii", EdgeType.CAN_READ));
        edges.add(e("policy:BillingRead", "resource:billing_ledger", EdgeType.CAN_READ));
        edges.add(e("policy:BillingRead", "resource:payment_gateway", EdgeType.CAN_READ));
        edges.add(e("policy:BillingWrite", "resource:billing_ledger", EdgeType.CAN_WRITE));
        edges.add(e("policy:BillingWrite", "resource:payment_gateway", EdgeType.CAN_ADMIN));
        edges.add(e("policy:ReadOnlyAccess", "resource:staging_cluster", EdgeType.CAN_READ));
        edges.add(e("policy:ReadOnlyAccess", "resource:feature_flags", EdgeType.CAN_READ));
        edges.add(e("policy:ReadOnlyAccess", "resource:cdn_bucket", EdgeType.CAN_READ));
        edges.add(e("policy:SecretsRead", "resource:prod_secrets", EdgeType.CAN_READ));
        edges.add(e("policy:SecretsRead", "resource:kms_keys", EdgeType.CAN_READ));
        edges.add(e("policy:DeployPipeline", "resource:ci_cd_pipeline", EdgeType.CAN_WRITE));
        edges.add(e("policy:DeployPipeline", "resource:analytics_warehouse", EdgeType.CAN_WRITE));
        edges.add(e("policy:DeployPipeline", "resource:staging_cluster", EdgeType.CAN_ADMIN));
        edges.add(e("policy:DeployPipeline", "resource:feature_flags", EdgeType.CAN_WRITE));
        edges.add(e("policy:SupportTickets", "resource:support_tickets", EdgeType.CAN_WRITE));
        edges.add(e("policy:AuditAccess", "resource:audit_logs", EdgeType.CAN_READ));
        edges.add(e("policy:AuditAccess", "resource:hr_records", EdgeType.CAN_READ));
        edges.add(e("policy:IAMFullAccess", "resource:iam_core", EdgeType.CAN_ADMIN));
        edges.add(e("policy:IAMFullAccess", "resource:kms_keys", EdgeType.CAN_ADMIN));
        edges.add(e("policy:IAMFullAccess", "resource:prod_secrets", EdgeType.CAN_READ));

        return edges;
    }

    private static GraphEdgeData e(String source, String target, EdgeType type) {
        return new GraphEdgeData(source, target, type);
    }
}
