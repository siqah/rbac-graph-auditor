package com.rbacauditor.ingest;

import com.rbacauditor.graph.EdgeType;
import com.rbacauditor.graph.GraphEdgeData;
import com.rbacauditor.graph.GraphNodeData;
import com.rbacauditor.graph.NodeType;
import com.rbacauditor.graph.Sensitivity;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.StringReader;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Edge-centric CSV import. Required columns: {@code source}, {@code target}, {@code edge_type}.
 * Optional node columns: {@code source_type}, {@code source_sensitivity}, {@code source_label},
 * {@code target_type}, {@code target_sensitivity}, {@code target_label}.
 */
@Component
public class CsvPolicyParser {

    private static final Set<String> REQUIRED_COLUMNS = Set.of("source", "target", "edge_type");

    public ParsedPolicy parse(String content) {
        if (content == null || content.isBlank()) {
            throw new IngestException("Policy file is empty.");
        }
        String normalizedContent = content.charAt(0) == '\uFEFF' ? content.substring(1) : content;

        CSVFormat format = CSVFormat.DEFAULT.builder()
                .setHeader()
                .setSkipHeaderRecord(true)
                .setIgnoreEmptyLines(true)
                .setTrim(true)
                .get();

        try (CSVParser parser = CSVParser.parse(new StringReader(normalizedContent), format)) {
            Map<String, Integer> columns = normalizeHeader(parser.getHeaderMap());
            for (String required : REQUIRED_COLUMNS) {
                if (!columns.containsKey(required)) {
                    throw new IngestException("CSV header must include the columns: source, target, edge_type. Optional node columns are source_type, source_sensitivity, source_label, target_type, target_sensitivity, target_label.");
                }
            }

            Map<String, NodeAccumulator> nodes = new LinkedHashMap<>();
            List<GraphEdgeData> edges = new ArrayList<>();
            int rowNumber = 1;
            int dataRows = 0;

            for (CSVRecord record : parser) {
                rowNumber++;
                if (isBlankRow(record)) {
                    continue;
                }
                dataRows++;
                String context = "CSV row " + rowNumber;
                try {
                    String source = PolicyGraphAssembler.validateExternalId(value(record, columns, "source"), context + " source");
                    String target = PolicyGraphAssembler.validateExternalId(value(record, columns, "target"), context + " target");
                    EdgeType edgeType = PolicyGraphAssembler.parseEdgeType(value(record, columns, "edge_type"), context);

                    mergeEndpoint(nodes, source, columns, record, "source", context);
                    mergeEndpoint(nodes, target, columns, record, "target", context);
                    edges.add(new GraphEdgeData(source, target, edgeType));
                } catch (IngestException ex) {
                    String message = ex.getMessage();
                    if (message != null && message.startsWith("CSV row ")) {
                        throw ex;
                    }
                    throw new IngestException(context + ": " + message);
                }
            }

            if (dataRows == 0) {
                throw new IngestException("CSV contains no data rows.");
            }

            List<GraphNodeData> declaredNodes = new ArrayList<>();
            for (NodeAccumulator node : nodes.values()) {
                declaredNodes.add(new GraphNodeData(node.id, node.type, node.sensitivity, node.label));
            }
            return PolicyGraphAssembler.assemble(declaredNodes, edges, List.of());
        } catch (IOException | IllegalArgumentException ex) {
            throw new IngestException("Invalid CSV policy export: " + ex.getMessage());
        }
    }

    private void mergeEndpoint(Map<String, NodeAccumulator> nodes, String id, Map<String, Integer> columns,
                               CSVRecord record, String prefix, String context) {
        String rawType = value(record, columns, prefix + "_type");
        String rawSensitivity = value(record, columns, prefix + "_sensitivity");
        String rawLabel = value(record, columns, prefix + "_label");
        String nodeContext = context + " (" + prefix + " '" + id + "')";

        NodeAccumulator node = nodes.get(id);
        boolean isNew = node == null;
        if (isNew) {
            node = new NodeAccumulator(id);
        }

        if (rawType != null) {
            NodeType parsedType = PolicyGraphAssembler.parseNodeType(rawType, nodeContext);
            if (node.typeExplicit && node.type != parsedType) {
                throw new IngestException(nodeContext + ": conflicting type '" + parsedType + "' (previously " + node.type + ").");
            }
            node.type = parsedType;
            node.typeExplicit = true;
        }
        if (node.type == null) {
            node.type = PolicyGraphAssembler.inferType(id);
            if (node.type == null) {
                throw new IngestException(nodeContext + ": cannot infer node type; set " + prefix + "_type or use a typed prefix like user:/group:/role:/policy:/resource:.");
            }
        }

        if (rawSensitivity != null) {
            Sensitivity parsedSensitivity = PolicyGraphAssembler.parseSensitivity(rawSensitivity, nodeContext);
            if (node.sensitivityExplicit && node.sensitivity != parsedSensitivity) {
                throw new IngestException(nodeContext + ": conflicting sensitivity '" + parsedSensitivity + "' (previously " + node.sensitivity + ").");
            }
            node.sensitivity = parsedSensitivity;
            node.sensitivityExplicit = true;
        }
        if (node.sensitivity == null) {
            node.sensitivity = Sensitivity.LOW;
        }

        if (rawLabel != null) {
            String parsedLabel = PolicyGraphAssembler.normalizeLabel(rawLabel, id, nodeContext);
            if (node.labelExplicit && !node.label.equals(parsedLabel)) {
                throw new IngestException(nodeContext + ": conflicting label '" + parsedLabel + "' (previously '" + node.label + "').");
            }
            node.label = parsedLabel;
            node.labelExplicit = true;
        }
        if (node.label == null) {
            node.label = id;
        }

        if (isNew) {
            nodes.put(id, node);
        }
    }

    private Map<String, Integer> normalizeHeader(Map<String, Integer> headerMap) {
        Map<String, Integer> columns = new HashMap<>();
        for (Map.Entry<String, Integer> entry : headerMap.entrySet()) {
            String raw = entry.getKey() == null ? "" : entry.getKey();
            if (!raw.isEmpty() && raw.charAt(0) == '\uFEFF') {
                raw = raw.substring(1);
            }
            String normalized = raw.trim().toLowerCase(Locale.ROOT).replace(' ', '_').replace('-', '_');
            columns.put(normalized, entry.getValue());
        }
        return columns;
    }

    private boolean isBlankRow(CSVRecord record) {
        for (String value : record.values()) {
            if (value != null && !value.isBlank()) {
                return false;
            }
        }
        return true;
    }

    private String value(CSVRecord record, Map<String, Integer> columns, String column) {
        Integer index = columns.get(column);
        if (index == null || index >= record.size()) {
            return null;
        }
        String value = record.get(index);
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }

    private static final class NodeAccumulator {
        private final String id;
        private NodeType type;
        private Sensitivity sensitivity;
        private String label;
        private boolean typeExplicit;
        private boolean sensitivityExplicit;
        private boolean labelExplicit;

        private NodeAccumulator(String id) {
            this.id = id;
        }
    }
}
