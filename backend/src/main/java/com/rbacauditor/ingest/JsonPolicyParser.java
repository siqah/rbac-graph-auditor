package com.rbacauditor.ingest;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.rbacauditor.graph.EdgeType;
import com.rbacauditor.graph.GraphEdgeData;
import com.rbacauditor.graph.GraphNodeData;
import com.rbacauditor.graph.NodeType;
import com.rbacauditor.graph.Sensitivity;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Parses JSON policy exports:
 * <pre>
 * {
 *   "nodes": [{ "id": "user:alice", "type": "USER", "label": "Alice", "sensitivity": "LOW" }],
 *   "edges": [{ "source": "user:alice", "target": "role:admin", "type": "ASSUMES" }]
 * }
 * </pre>
 */
@Component
public class JsonPolicyParser {

    private final ObjectMapper objectMapper;

    public JsonPolicyParser(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper.copy()
                .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);
    }

    public ParsedPolicy parse(String content) {
        if (content == null || content.isBlank()) {
            throw new IngestException("Policy file is empty.");
        }
        JsonPolicyDocument document;
        try {
            document = objectMapper.readValue(content, JsonPolicyDocument.class);
        } catch (JsonProcessingException ex) {
            throw new IngestException("Invalid JSON policy export: " + ex.getOriginalMessage());
        }
        if (document == null) {
            throw new IngestException("Policy file is empty.");
        }

        List<JsonNodeSpec> rawNodes = document.nodes == null ? List.of() : document.nodes;
        List<JsonEdgeSpec> rawEdges = document.edges == null ? List.of() : document.edges;

        List<GraphNodeData> nodes = new ArrayList<>();
        Set<String> seenNodeIds = new HashSet<>();
        for (int i = 0; i < rawNodes.size(); i++) {
            JsonNodeSpec spec = rawNodes.get(i);
            String context = "Node #" + (i + 1);
            if (spec == null) {
                throw new IngestException(context + ": node must not be null.");
            }
            String id = PolicyGraphAssembler.validateExternalId(spec.id, context);
            if (!seenNodeIds.add(id)) {
                throw new IngestException("Duplicate node id '" + id + "' in JSON export.");
            }
            context = "Node '" + id + "'";
            NodeType type = PolicyGraphAssembler.parseNodeType(spec.type, context);
            if (type == null) {
                type = PolicyGraphAssembler.inferType(id);
                if (type == null) {
                    throw new IngestException(context + ": node type is required (cannot infer from id prefix).");
                }
            }
            Sensitivity sensitivity = PolicyGraphAssembler.parseSensitivity(spec.sensitivity, context);
            if (sensitivity == null) {
                sensitivity = Sensitivity.LOW;
            }
            String label = PolicyGraphAssembler.normalizeLabel(spec.label, id, context);
            nodes.add(new GraphNodeData(id, type, sensitivity, label));
        }

        List<GraphEdgeData> edges = new ArrayList<>();
        for (int i = 0; i < rawEdges.size(); i++) {
            JsonEdgeSpec spec = rawEdges.get(i);
            String context = "Edge #" + (i + 1);
            if (spec == null) {
                throw new IngestException(context + ": edge must not be null.");
            }
            String source = PolicyGraphAssembler.validateExternalId(spec.source, context + " source");
            String target = PolicyGraphAssembler.validateExternalId(spec.target, context + " target");
            EdgeType edgeType = PolicyGraphAssembler.parseEdgeType(spec.type, context);
            edges.add(new GraphEdgeData(source, target, edgeType));
        }

        return PolicyGraphAssembler.assemble(nodes, edges, List.of());
    }

    static class JsonPolicyDocument {
        public List<JsonNodeSpec> nodes;
        public List<JsonEdgeSpec> edges;
    }

    static class JsonNodeSpec {
        @JsonAlias("externalId")
        public String id;
        @JsonAlias("nodeType")
        public String type;
        public String sensitivity;
        public String label;
    }

    static class JsonEdgeSpec {
        @JsonAlias("from")
        public String source;
        @JsonAlias("to")
        public String target;
        @JsonAlias("edgeType")
        public String type;
    }
}
