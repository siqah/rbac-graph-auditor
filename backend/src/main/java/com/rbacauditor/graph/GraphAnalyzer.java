package com.rbacauditor.graph;

import com.rbacauditor.finding.domain.FindingKeys;
import org.springframework.stereotype.Component;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Deterministic, dependency-free graph analysis over a normalized access graph.
 *
 * <p>Complexity (V = nodes, E = edges, U = identities):</p>
 * <ul>
 *   <li>Shortest escalation paths: O(U * (V + E)) with BFS per identity.</li>
 *   <li>Circular inheritance: O(V + E) using Tarjan's strongly connected components.</li>
 *   <li>Blast radius: O(U * (V + E)) using iterative DFS reachability per identity.</li>
 *   <li>Shadow admins: threshold rule evaluated over DFS reachability with BFS path reconstruction.</li>
 * </ul>
 */
@Component
public class GraphAnalyzer {

    /** A user becomes a shadow admin when they reach at least this share of critical resources. */
    private static final double SHADOW_ADMIN_CRITICAL_SHARE = 0.6;
    private static final int SHADOW_ADMIN_MIN_CRITICAL = 2;
    private static final int SHADOW_ADMIN_CRITICAL_SEVERITY_FLOOR = 4;
    private static final int MAX_TITLE_LENGTH = 240;

    public AnalysisResult analyze(GraphData graph) {
        Map<String, GraphNodeData> nodeIndex = graph.nodeIndex();
        List<String> nodeIds = new ArrayList<>(nodeIndex.keySet());
        Map<String, List<GraphEdgeData>> adjacency = buildAdjacency(graph, nodeIndex);

        List<FindingDraft> findings = new ArrayList<>();

        // BFS from every identity: shortest escalation proofs and reusable shortest-path trees.
        Map<String, BfsResult> shortestPathTrees = new LinkedHashMap<>();
        for (String userId : nodeIds) {
            GraphNodeData user = nodeIndex.get(userId);
            if (user.nodeType() != NodeType.USER) {
                continue;
            }
            BfsResult bfs = breadthFirstSearch(userId, nodeIndex, adjacency);
            shortestPathTrees.put(userId, bfs);
            findings.addAll(escalationFindings(user, bfs, nodeIndex));
        }

        // Tarjan's SCC algorithm: circular inheritance.
        findings.addAll(cycleFindings(nodeIds, nodeIndex, adjacency));

        // DFS reachability per identity: blast radius ranking.
        List<UserReach> reaches = new ArrayList<>();

        for (String userId : nodeIds) {
            GraphNodeData user = nodeIndex.get(userId);
            if (user.nodeType() == NodeType.USER) {
                reaches.add(computeReachability(user, nodeIndex, adjacency));
            }
        }
        
        List<UserReach> ranked = reaches.stream()
                .sorted(Comparator.comparingInt(UserReach::reachableResources).reversed()
                        .thenComparing(Comparator.comparingInt(UserReach::criticalResources).reversed())
                        .thenComparing(UserReach::externalId))
                .toList();

        List<BlastRadiusEntry> blastRadius = new ArrayList<>();
        for (int i = 0; i < ranked.size(); i++) {
            UserReach reach = ranked.get(i);
            blastRadius.add(new BlastRadiusEntry(
                    i + 1,
                    reach.externalId(),
                    reach.label(),
                    reach.reachableResources(),
                    reach.criticalResources(),
                    reach.highResources(),
                    reach.mediumResources(),
                    reach.lowResources(),
                    reach.reachableRoles(),
                    reach.reachableNodes()
            ));
        }

        // Shadow admins: identities whose blast radius covers a dominant share of critical resources.
        findings.addAll(shadowAdminFindings(nodeIndex, reaches, shortestPathTrees));

        return new AnalysisResult(List.copyOf(findings), List.copyOf(blastRadius), AnalysisSummary.of(graph, findings));
    }

    // -------------------------------------------------------------------------
    // BFS: shortest escalation paths
    // -------------------------------------------------------------------------

    private List<FindingDraft> escalationFindings(GraphNodeData user, BfsResult bfs, Map<String, GraphNodeData> nodeIndex) {
        List<FindingDraft> findings = new ArrayList<>();
        List<String> reachableSinks = new ArrayList<>();
        for (Map.Entry<String, Integer> entry : bfs.distance().entrySet()) {
            GraphNodeData target = nodeIndex.get(entry.getKey());
            if (target != null && isSensitiveTarget(target)) {
                reachableSinks.add(target.externalId());
            }
        }
        reachableSinks.sort(String::compareTo);

        for (String targetId : reachableSinks) {
            GraphNodeData target = nodeIndex.get(targetId);
            List<GraphEdgeData> edges = reconstructPath(user.externalId(), targetId, bfs);
            if (edges.isEmpty()) {
                continue;
            }
            List<PathNode> pathNodes = new ArrayList<>();
            pathNodes.add(user.toPathNode());
            for (GraphEdgeData edge : edges) {
                pathNodes.add(nodeIndex.get(edge.target()).toPathNode());
            }
            FindingPath path = new FindingPath(pathNodes, edges.stream().map(GraphEdgeData::toPathEdge).toList());
            Severity severity = target.sensitivity() == Sensitivity.CRITICAL ? Severity.CRITICAL : Severity.HIGH;
            int hops = edges.size();
            String title = truncate("Privilege escalation: " + user.label() + " → " + target.label());
            String chain = String.join(" → ", pathNodes.stream().map(PathNode::externalId).toList());
            String description = user.label() + " can reach " + target.label()
                    + " (" + target.nodeType() + ", " + target.sensitivity() + ") in " + hops
                    + (hops == 1 ? " hop" : " hops") + ". Shortest proof: " + chain + ".";
            findings.add(new FindingDraft(
                    FindingKeys.escalation(user.externalId(), targetId),
                    FindingType.ESCALATION_PATH,
                    severity,
                    user.externalId(),
                    targetId,
                    path,
                    title,
                    description
            ));
        }
        return findings;
    }

    /**
     * Escalation sinks are privileged roles and sensitive resources (HIGH or CRITICAL).
     * Policy nodes describe capabilities and are never treated as endpoints themselves;
     * the role or resource unlocked by a policy is the proof target.
     */
    private static boolean isSensitiveTarget(GraphNodeData node) {
        return (node.nodeType() == NodeType.ROLE || node.nodeType() == NodeType.RESOURCE)
                && node.sensitivity().isSensitive();
    }

    private BfsResult breadthFirstSearch(String start, Map<String, GraphNodeData> nodeIndex,
                                         Map<String, List<GraphEdgeData>> adjacency) {
        Map<String, Integer> distance = new HashMap<>();
        Map<String, GraphEdgeData> parentEdge = new HashMap<>();
        Deque<String> queue = new ArrayDeque<>();
        distance.put(start, 0);
        queue.add(start);
        while (!queue.isEmpty()) {
            String current = queue.removeFirst();
            int nextDistance = distance.get(current) + 1;
            for (GraphEdgeData edge : adjacency.getOrDefault(current, List.of())) {
                if (!nodeIndex.containsKey(edge.target()) || distance.containsKey(edge.target())) {
                    continue;
                }
                distance.put(edge.target(), nextDistance);
                parentEdge.put(edge.target(), edge);
                queue.addLast(edge.target());
            }
        }
        return new BfsResult(distance, parentEdge);
    }

    private List<GraphEdgeData> reconstructPath(String source, String target, BfsResult bfs) {
        List<GraphEdgeData> reversed = new ArrayList<>();
        String current = target;
        while (!current.equals(source)) {
            GraphEdgeData edge = bfs.parentEdge().get(current);
            if (edge == null) {
                return List.of();
            }
            reversed.add(edge);
            current = edge.source();
        }
        List<GraphEdgeData> path = new ArrayList<>(reversed.size());
        for (int i = reversed.size() - 1; i >= 0; i--) {
            path.add(reversed.get(i));
        }
        return path;
    }

    // -------------------------------------------------------------------------
    // Tarjan SCC: circular inheritance
    // -------------------------------------------------------------------------

    private List<FindingDraft> cycleFindings(List<String> nodeIds, Map<String, GraphNodeData> nodeIndex,
                                             Map<String, List<GraphEdgeData>> adjacency) {
        int n = nodeIds.size();
        Map<String, Integer> indexByNode = new HashMap<>();
        for (int i = 0; i < n; i++) {
            indexByNode.put(nodeIds.get(i), i);
        }

        @SuppressWarnings("unchecked")
        List<Integer>[] intAdjacency = new List[n];
        for (int i = 0; i < n; i++) {
            String id = nodeIds.get(i);
            List<Integer> neighbors = new ArrayList<>();
            for (GraphEdgeData edge : adjacency.getOrDefault(id, List.of())) {
                Integer targetIndex = indexByNode.get(edge.target());
                if (targetIndex != null) {
                    neighbors.add(targetIndex);
                }
            }
            intAdjacency[i] = neighbors;
        }

        int[] discovery = new int[n];
        Arrays.fill(discovery, -1);
        int[] low = new int[n];
        boolean[] onStack = new boolean[n];
        Deque<Integer> stack = new ArrayDeque<>();
        int[] counter = {0};
        List<List<Integer>> components = new ArrayList<>();

        for (int v = 0; v < n; v++) {
            if (discovery[v] == -1) {
                strongConnect(v, intAdjacency, discovery, low, onStack, stack, counter, components);
            }
        }

        List<FindingDraft> findings = new ArrayList<>();
        for (List<Integer> component : components) {
            List<String> memberIds = component.stream().map(nodeIds::get).sorted().toList();
            boolean selfLoop = memberIds.size() == 1
                    && adjacency.getOrDefault(memberIds.get(0), List.of()).stream()
                    .anyMatch(e -> e.target().equals(memberIds.get(0)));
            if (memberIds.size() <= 1 && !selfLoop) {
                continue;
            }
            findings.add(buildCycleFinding(memberIds, selfLoop, nodeIndex, adjacency));
        }
        findings.sort(Comparator.comparing(FindingDraft::sourceExternalId));
        return findings;
    }

    private void strongConnect(int v, List<Integer>[] adjacency, int[] discovery, int[] low,
                               boolean[] onStack, Deque<Integer> stack, int[] counter,
                               List<List<Integer>> components) {
        discovery[v] = low[v] = counter[0]++;
        stack.push(v);
        onStack[v] = true;

        for (int w : adjacency[v]) {
            if (discovery[w] == -1) {
                strongConnect(w, adjacency, discovery, low, onStack, stack, counter, components);
                low[v] = Math.min(low[v], low[w]);
            } else if (onStack[w]) {
                low[v] = Math.min(low[v], discovery[w]);
            }
        }

        if (low[v] == discovery[v]) {
            List<Integer> component = new ArrayList<>();
            int w;
            do {
                w = stack.pop();
                onStack[w] = false;
                component.add(w);
            } while (w != v);
            components.add(component);
        }
    }

    private FindingDraft buildCycleFinding(List<String> memberIds, boolean selfLoop,
                                           Map<String, GraphNodeData> nodeIndex,
                                           Map<String, List<GraphEdgeData>> adjacency) {
        String start = memberIds.get(0);
        Set<String> component = new HashSet<>(memberIds);
        List<GraphEdgeData> cycleEdges = new ArrayList<>();

        if (selfLoop) {
            cycleEdges.add(adjacency.getOrDefault(start, List.of()).stream()
                    .filter(e -> e.target().equals(start))
                    .findFirst()
                    .orElseThrow());
        } else {
            Set<String> visited = new HashSet<>();
            visited.add(start);
            findCycleFrom(start, start, component, adjacency, visited, cycleEdges);
        }

        List<String> cycleNodeIds = new ArrayList<>();
        if (selfLoop) {
            cycleNodeIds.add(start);
        } else {
            for (GraphEdgeData edge : cycleEdges) {
                cycleNodeIds.add(edge.source());
            }
        }

        List<PathNode> pathNodes = cycleNodeIds.stream().map(id -> nodeIndex.get(id).toPathNode()).toList();
        FindingPath path = new FindingPath(pathNodes, cycleEdges.stream().map(GraphEdgeData::toPathEdge).toList());

        Severity severity = Severity.MEDIUM;
        for (String memberId : memberIds) {
            Sensitivity sensitivity = nodeIndex.get(memberId).sensitivity();
            if (sensitivity == Sensitivity.CRITICAL) {
                severity = Severity.CRITICAL;
                break;
            }
            if (sensitivity == Sensitivity.HIGH) {
                severity = Severity.HIGH;
            }
        }

        String title = truncate(buildCycleTitle(pathNodes));
        StringBuilder externalChain = new StringBuilder();
        for (int i = 0; i < pathNodes.size(); i++) {
            if (i > 0) {
                externalChain.append(" → ");
            }
            externalChain.append(pathNodes.get(i).externalId());
        }
        externalChain.append(" → ").append(start);

        StringBuilder description = new StringBuilder();
        description.append("Circular inheritance detected: ").append(externalChain).append(".");
        if (selfLoop) {
            description.append(" This node can reach itself through a self-loop.");
        } else {
            description.append(" Naive policy evaluators can loop forever and permissions silently propagate around the cycle.");
        }
        if (memberIds.size() > cycleNodeIds.size()) {
            description.append(" The strongly connected component has ").append(memberIds.size())
                    .append(" members, including ");
            List<String> extra = memberIds.stream().filter(id -> !cycleNodeIds.contains(id)).toList();
            description.append(String.join(", ", extra)).append(".");
        }

        return new FindingDraft(
                FindingKeys.cycle(memberIds),
                FindingType.CYCLE,
                severity,
                start,
                null,
                path,
                title,
                description.toString()
        );
    }

    private boolean findCycleFrom(String start, String current, Set<String> component,
                                  Map<String, List<GraphEdgeData>> adjacency,
                                  Set<String> visited, List<GraphEdgeData> path) {
        for (GraphEdgeData edge : adjacency.getOrDefault(current, List.of())) {
            String next = edge.target();
            if (!component.contains(next)) {
                continue;
            }
            if (next.equals(start)) {
                path.add(edge);
                return true;
            }
            if (!visited.contains(next)) {
                visited.add(next);
                path.add(edge);
                if (findCycleFrom(start, next, component, adjacency, visited, path)) {
                    return true;
                }
                path.remove(path.size() - 1);
            }
        }
        return false;
    }

    private String buildCycleTitle(List<PathNode> cycleNodes) {
        if (cycleNodes.size() == 1) {
            return "Self-referencing inheritance: " + cycleNodes.get(0).label();
        }
        if (cycleNodes.size() == 2) {
            return "Circular inheritance: " + cycleNodes.get(0).label() + " ⇄ " + cycleNodes.get(1).label();
        }
        List<String> labels = new ArrayList<>();
        int limit = Math.min(cycleNodes.size(), 3);
        for (int i = 0; i < limit; i++) {
            labels.add(cycleNodes.get(i).label());
        }
        String joined = String.join(" → ", labels);
        if (cycleNodes.size() > 3) {
            return "Circular inheritance: " + joined + " → …";
        }
        return "Circular inheritance: " + joined + " → " + cycleNodes.get(0).label();
    }

    // -------------------------------------------------------------------------
    // DFS reachability: blast radius + shadow admins
    // -------------------------------------------------------------------------

    private UserReach computeReachability(GraphNodeData user, Map<String, GraphNodeData> nodeIndex,
                                          Map<String, List<GraphEdgeData>> adjacency) {
        Set<String> visited = new LinkedHashSet<>();
        Deque<String> stack = new ArrayDeque<>();
        stack.push(user.externalId());
        visited.add(user.externalId());

        while (!stack.isEmpty()) {
            String current = stack.pop();
            List<GraphEdgeData> edges = adjacency.getOrDefault(current, List.of());
            // Push neighbors in reverse so DFS visits them in deterministic sorted order.
            for (int i = edges.size() - 1; i >= 0; i--) {
                String next = edges.get(i).target();
                if (nodeIndex.containsKey(next) && visited.add(next)) {
                    stack.push(next);
                }
            }
        }

        int critical = 0;
        int high = 0;
        int medium = 0;
        int low = 0;
        int resources = 0;
        int roles = 0;
        List<String> criticalResourceIds = new ArrayList<>();
        for (String id : visited) {
            if (id.equals(user.externalId())) {
                continue;
            }
            GraphNodeData node = nodeIndex.get(id);
            if (node == null) {
                continue;
            }
            if (node.nodeType() == NodeType.RESOURCE) {
                resources++;
                switch (node.sensitivity()) {
                    case CRITICAL -> {
                        critical++;
                        criticalResourceIds.add(id);
                    }
                    case HIGH -> high++;
                    case MEDIUM -> medium++;
                    case LOW -> low++;
                }
            } else if (node.nodeType() == NodeType.ROLE) {
                roles++;
            }
        }
        criticalResourceIds.sort(String::compareTo);
        return new UserReach(user.externalId(), user.label(), resources, critical, high, medium, low,
                roles, Math.max(0, visited.size() - 1), criticalResourceIds);
    }

    private List<FindingDraft> shadowAdminFindings(Map<String, GraphNodeData> nodeIndex,
                                                   List<UserReach> reaches,
                                                   Map<String, BfsResult> shortestPathTrees) {
        int totalCriticalResources = 0;
        for (GraphNodeData node : nodeIndex.values()) {
            if (node.nodeType() == NodeType.RESOURCE && node.sensitivity() == Sensitivity.CRITICAL) {
                totalCriticalResources++;
            }
        }
        int threshold = Math.max(SHADOW_ADMIN_MIN_CRITICAL,
                (int) Math.ceil(totalCriticalResources * SHADOW_ADMIN_CRITICAL_SHARE));
        if (totalCriticalResources < SHADOW_ADMIN_MIN_CRITICAL) {
            return List.of();
        }

        List<FindingDraft> findings = new ArrayList<>();
        for (UserReach reach : reaches) {
            if (reach.criticalResources() < threshold) {
                continue;
            }
            GraphNodeData user = nodeIndex.get(reach.externalId());
            BfsResult bfs = shortestPathTrees.get(reach.externalId());
            Map<String, GraphEdgeData> treeEdges = new LinkedHashMap<>();
            List<PathNode> pathNodes = new ArrayList<>();
            pathNodes.add(user.toPathNode());

            List<String> criticalResources = reach.criticalResourceIds().stream().sorted().toList();
            for (String resourceId : criticalResources) {
                pathNodes.add(nodeIndex.get(resourceId).toPathNode());
                for (GraphEdgeData edge : reconstructPath(user.externalId(), resourceId, bfs)) {
                    treeEdges.putIfAbsent(edge.triple(), edge);
                }
            }

            FindingPath path = new FindingPath(pathNodes, treeEdges.values().stream().map(GraphEdgeData::toPathEdge).toList());
            Severity severity = (reach.criticalResources() >= SHADOW_ADMIN_CRITICAL_SEVERITY_FLOOR
                    || reach.criticalResources() == totalCriticalResources) ? Severity.CRITICAL : Severity.HIGH;

            String title = truncate("Shadow admin: " + user.label());
            List<String> criticalLabels = criticalResources.stream()
                    .limit(5)
                    .map(id -> nodeIndex.get(id).label())
                    .toList();
            String criticalList = String.join(", ", criticalLabels)
                    + (criticalResources.size() > criticalLabels.size() ? ", …" : "");
            String description = user.label() + " reaches " + reach.reachableResources() + " of "
                    + totalResources(nodeIndex) + " resources, including " + reach.criticalResources()
                    + " critical resources (" + criticalList + "). That is "
                    + Math.round((reach.criticalResources() * 100.0) / totalCriticalResources)
                    + "% of all critical resources in this snapshot.";

            findings.add(new FindingDraft(
                    FindingKeys.shadowAdmin(user.externalId()),
                    FindingType.SHADOW_ADMIN,
                    severity,
                    user.externalId(),
                    null,
                    path,
                    title,
                    description
            ));
        }
        return findings;
    }

    private int totalResources(Map<String, GraphNodeData> nodeIndex) {
        int count = 0;
        for (GraphNodeData node : nodeIndex.values()) {
            if (node.nodeType() == NodeType.RESOURCE) {
                count++;
            }
        }
        return count;
    }

    // -------------------------------------------------------------------------
    // Shared helpers
    // -------------------------------------------------------------------------

    private Map<String, List<GraphEdgeData>> buildAdjacency(GraphData graph, Map<String, GraphNodeData> nodeIndex) {
        Map<String, List<GraphEdgeData>> adjacency = new HashMap<>();
        for (GraphEdgeData edge : graph.edges()) {
            if (!nodeIndex.containsKey(edge.source()) || !nodeIndex.containsKey(edge.target())) {
                continue;
            }
            adjacency.computeIfAbsent(edge.source(), key -> new ArrayList<>()).add(edge);
        }
        // GraphData already sorts edges, so every adjacency list is sorted by (target, edgeType).
        return adjacency;
    }

    private String truncate(String value) {
        if (value.length() <= MAX_TITLE_LENGTH) {
            return value;
        }
        return value.substring(0, MAX_TITLE_LENGTH - 3) + "...";
    }

    private record BfsResult(Map<String, Integer> distance, Map<String, GraphEdgeData> parentEdge) {
    }

    private record UserReach(
            String externalId,
            String label,
            int reachableResources,
            int criticalResources,
            int highResources,
            int mediumResources,
            int lowResources,
            int reachableRoles,
            int reachableNodes,
            List<String> criticalResourceIds
    ) {
    }
}
