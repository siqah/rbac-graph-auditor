package com.rbacauditor.ingest;

import com.rbacauditor.graph.EdgeType;
import com.rbacauditor.graph.GraphData;
import com.rbacauditor.graph.GraphEdgeData;
import com.rbacauditor.graph.GraphNodeData;
import com.rbacauditor.graph.NodeType;
import com.rbacauditor.graph.Sensitivity;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

/**
 * Shared validation and normalization for JSON, CSV, and PDF policy imports.
 */
public final class PolicyGraphAssembler {

    public static final int MAX_NODES = 2_000;
    public static final int MAX_EDGES = 8_000;
    public static final int MAX_EXTERNAL_ID_LENGTH = 160;
    public static final int MAX_LABEL_LENGTH = 200;

    private PolicyGraphAssembler() {
    }

    public static NodeType inferType(String externalId) {
        if (externalId == null) {
            return null;
        }
        int colon = externalId.indexOf(':');
        String prefix = (colon >= 0 ? externalId.substring(0, colon) : externalId).trim().toLowerCase(Locale.ROOT);
        return switch (prefix) {
            case "user", "users", "identity" -> NodeType.USER;
            case "group", "groups", "team" -> NodeType.GROUP;
            case "role", "roles" -> NodeType.ROLE;
            case "policy", "policies" -> NodeType.POLICY;
            case "resource", "resources", "res" -> NodeType.RESOURCE;
            default -> null;
        };
    }

    public static NodeType parseNodeType(String raw, String context) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return NodeType.valueOf(raw.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            throw new IngestException(context + ": unknown node type '" + raw.trim()
                    + "'. Expected USER, GROUP, ROLE, POLICY or RESOURCE.");
        }
    }

    public static Sensitivity parseSensitivity(String raw, String context) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return Sensitivity.valueOf(raw.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            throw new IngestException(context + ": unknown sensitivity '" + raw.trim()
                    + "'. Expected LOW, MEDIUM, HIGH or CRITICAL.");
        }
    }

    public static EdgeType parseEdgeType(String raw, String context) {
        if (raw == null || raw.isBlank()) {
            throw new IngestException(context + ": edge type is required.");
        }
        try {
            return EdgeType.valueOf(raw.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            throw new IngestException(context + ": unknown edge type '" + raw.trim()
                    + "'. Expected MEMBER_OF, ASSUMES, GRANTS, CAN_READ, CAN_WRITE, CAN_DELETE or CAN_ADMIN.");
        }
    }

    public static String validateExternalId(String raw, String context) {
        if (raw == null || raw.isBlank()) {
            throw new IngestException(context + ": external id is required.");
        }
        String id = raw.trim();
        if (id.length() > MAX_EXTERNAL_ID_LENGTH) {
            throw new IngestException(context + ": external id exceeds " + MAX_EXTERNAL_ID_LENGTH + " characters.");
        }
        for (int i = 0; i < id.length(); i++) {
            if (Character.isWhitespace(id.charAt(i)) || Character.isISOControl(id.charAt(i))) {
                throw new IngestException(context + ": external id '" + id + "' must not contain whitespace or control characters.");
            }
        }
        return id;
    }

    public static String normalizeLabel(String raw, String fallback, String context) {
        if (raw == null || raw.isBlank()) {
            return fallback;
        }
        String label = raw.trim();
        if (label.length() > MAX_LABEL_LENGTH) {
            throw new IngestException(context + ": label exceeds " + MAX_LABEL_LENGTH + " characters.");
        }
        return label;
    }

    /**
     * Assembles declared nodes and raw edges into a canonical graph. Endpoints that were
     * referenced by an edge but not declared are auto-created from their prefix and reported
     * as warnings; duplicate edges are skipped with a warning.
     */
    public static ParsedPolicy assemble(List<GraphNodeData> declaredNodes, List<GraphEdgeData> rawEdges,
                                         List<String> initialWarnings) {
        Map<String, GraphNodeData> nodes = new TreeMap<>();
        for (GraphNodeData node : declaredNodes) {
            if (nodes.put(node.externalId(), node) != null) {
                throw new IngestException("Duplicate node id '" + node.externalId() + "'.");
            }
        }
        if (nodes.size() > MAX_NODES) {
            throw new IngestException("Policy export exceeds the limit of " + MAX_NODES + " nodes.");
        }

        List<String> warnings = new ArrayList<>(initialWarnings);
        Set<String> seenEdges = new HashSet<>();
        List<GraphEdgeData> edges = new ArrayList<>();

        for (GraphEdgeData edge : rawEdges) {
            ensureEndpoint(edge.source(), nodes, warnings);
            ensureEndpoint(edge.target(), nodes, warnings);
            if (!seenEdges.add(edge.triple())) {
                warnings.add("Skipped duplicate edge " + edge.source() + " -[" + edge.edgeType() + "]-> " + edge.target() + ".");
                continue;
            }
            edges.add(edge);
        }

        if (nodes.size() > MAX_NODES) {
            throw new IngestException("Policy export exceeds the limit of " + MAX_NODES + " nodes.");
        }
        if (edges.size() > MAX_EDGES) {
            throw new IngestException("Policy export exceeds the limit of " + MAX_EDGES + " edges.");
        }
        if (nodes.isEmpty()) {
            throw new IngestException("Policy export contains no nodes or edges.");
        }

        return new ParsedPolicy(new GraphData(new ArrayList<>(nodes.values()), edges), List.copyOf(warnings));
    }

    private static void ensureEndpoint(String externalId, Map<String, GraphNodeData> nodes, List<String> warnings) {
        if (nodes.containsKey(externalId)) {
            return;
        }
        NodeType inferred = inferType(externalId);
        if (inferred == null) {
            throw new IngestException("Edge references unknown node '" + externalId
                    + "' and its type cannot be inferred. Declare the node or use a prefix such as user:, group:, role:, policy: or resource:.");
        }
        nodes.put(externalId, new GraphNodeData(externalId, inferred, Sensitivity.LOW, externalId));
        warnings.add("Auto-created missing node '" + externalId + "' as " + inferred + " (sensitivity LOW) from an edge reference.");
    }
}
