import dagre from '@dagrejs/dagre';
import type { GraphEdge, GraphNode } from './types';

export const NODE_WIDTH = 204;
export const NODE_HEIGHT = 58;

export interface LayoutResult {
  positions: Record<string, { x: number; y: number }>;
  width: number;
  height: number;
}

/**
 * Layered left-to-right layout using dagre (Sugiyama-style ranking with crossing reduction).
 * Identities end up on the left, then groups, roles, policies and resources on the right.
 */
export function layoutGraph(nodes: GraphNode[], edges: GraphEdge[]): LayoutResult {
  const graph = new dagre.graphlib.Graph({ multigraph: true, compound: false });
  graph.setGraph({
    rankdir: 'LR',
    align: undefined,
    nodesep: 18,
    ranksep: 96,
    edgesep: 12,
    marginx: 28,
    marginy: 28,
    ranker: 'network-simplex',
  });
  graph.setDefaultEdgeLabel(() => ({}));

  const ids = new Set<string>();
  for (const node of nodes) {
    ids.add(node.externalId);
    graph.setNode(node.externalId, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }
  edges.forEach((edge, index) => {
    if (ids.has(edge.source) && ids.has(edge.target)) {
      graph.setEdge(edge.source, edge.target, {}, `e${index}`);
    }
  });

  dagre.layout(graph);

  const positions: Record<string, { x: number; y: number }> = {};
  let maxX = 0;
  let maxY = 0;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;

  for (const node of nodes) {
    const laidOut = graph.node(node.externalId) as { x?: number; y?: number } | undefined;
    const x = (laidOut?.x ?? 0) - NODE_WIDTH / 2;
    const y = (laidOut?.y ?? 0) - NODE_HEIGHT / 2;
    positions[node.externalId] = { x, y };
    maxX = Math.max(maxX, x + NODE_WIDTH);
    maxY = Math.max(maxY, y + NODE_HEIGHT);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
  }

  if (!Number.isFinite(minX)) minX = 0;
  if (!Number.isFinite(minY)) minY = 0;

  // Normalize so the graph starts at a small padding offset.
  for (const id of Object.keys(positions)) {
    positions[id] = { x: positions[id].x - minX + 32, y: positions[id].y - minY + 32 };
  }

  return {
    positions,
    width: Math.max(0, maxX - minX + 64),
    height: Math.max(0, maxY - minY + 64),
  };
}
