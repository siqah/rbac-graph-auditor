import type { GraphEdge, GraphNode, NodeType } from './types';

export const NODE_WIDTH = 204;
export const NODE_HEIGHT = 58;

/** Semantic column for each node type, left to right: identities → groups → roles → policies → resources. */
export const NODE_LAYER: Record<NodeType, number> = {
  USER: 0,
  GROUP: 1,
  ROLE: 2,
  POLICY: 3,
  RESOURCE: 4,
};

const COLUMN_GAP = 68;
const ROW_GAP = 12;
const PADDING = 24;
/** Upper bound for crossing-reduction sweeps; convergence is checked every pass. */
const MAX_SWEEPS = 16;

export interface LayoutResult {
  positions: Record<string, { x: number; y: number }>;
  /** Compact column index (0 = leftmost) for every node — used to route backward and same-column edges. */
  columns: Record<string, number>;
  width: number;
  height: number;
}

export function nodeLayer(type: NodeType): number {
  return NODE_LAYER[type] ?? 0;
}

/**
 * Layered left-to-right layout with fixed semantic layers (one column per node type) and
 * barycentric crossing reduction inside each column.
 *
 * 1. Every node is assigned to the column of its node type (USER → GROUP → ROLE → POLICY → RESOURCE).
 *    Empty columns are collapsed so sparse graphs stay tight.
 * 2. Nodes start in a deterministic order (externalId) inside each column.
 * 3. Alternating left-to-right / right-to-left sweeps sort each column by the barycenter (average row)
 *    of its neighbours in the adjacent column — the classic Sugiyama heuristic. Same-column edges do
 *    not influence ordering because they cannot cross edges between columns. The best ordering seen
 *    across all sweeps is kept.
 * 4. Columns are centred vertically against the tallest column and spaced with a fixed grid.
 *
 * Complexity: O(S · (V + E + C)) where S ≤ 16 sweeps and C is the number of adjacent-column crossings
 * counted per sweep — effectively linear in the graph size for graphs of this scale.
 */
export function layoutGraph(nodes: GraphNode[], edges: GraphEdge[]): LayoutResult {
  if (nodes.length === 0) {
    return { positions: {}, columns: {}, width: 0, height: 0 };
  }

  const usedLayers = [...new Set(nodes.map((node) => nodeLayer(node.nodeType)))].sort((a, b) => a - b);
  const compactIndex = new Map<number, number>(usedLayers.map((layer, index) => [layer, index]));
  const columnCount = usedLayers.length;

  const columns: string[][] = Array.from({ length: columnCount }, () => []);
  const columnOf = new Map<string, number>();
  const sortedNodes = [...nodes].sort((a, b) => a.externalId.localeCompare(b.externalId));
  for (const node of sortedNodes) {
    const column = compactIndex.get(nodeLayer(node.nodeType)) ?? 0;
    columnOf.set(node.externalId, column);
    columns[column].push(node.externalId);
  }

  // Adjacency between neighbouring columns only — the pairs whose relative order can create crossings.
  const adjacent = new Map<string, string[]>();
  const link = (from: string, to: string) => {
    const list = adjacent.get(from);
    if (list) list.push(to);
    else adjacent.set(from, [to]);
  };
  for (const edge of edges) {
    const from = columnOf.get(edge.source);
    const to = columnOf.get(edge.target);
    if (from === undefined || to === undefined || Math.abs(from - to) !== 1) continue;
    link(edge.source, edge.target);
    link(edge.target, edge.source);
  }

  const sweep = (column: number, referenceColumn: number) => {
    const current = columns[column];
    const reference = columns[referenceColumn];
    const referenceIndex = new Map(reference.map((id, index) => [id, index]));
    const currentIndex = new Map(current.map((id, index) => [id, index]));
    const barycenter = new Map<string, number>();
    for (const id of current) {
      let sum = 0;
      let count = 0;
      for (const other of adjacent.get(id) ?? []) {
        if (columnOf.get(other) !== referenceColumn) continue;
        const index = referenceIndex.get(other);
        if (index === undefined) continue;
        sum += index;
        count += 1;
      }
      // Nodes without a neighbour in the reference column keep their current slot.
      barycenter.set(id, count === 0 ? (currentIndex.get(id) ?? 0) : sum / count);
    }
    // Array.prototype.sort is stable, so ties keep their previous relative order.
    current.sort((a, b) => (barycenter.get(a) ?? 0) - (barycenter.get(b) ?? 0));
  };

  const crossingsBetween = (leftColumn: number): number => {
    const left = columns[leftColumn];
    const right = columns[leftColumn + 1];
    const leftIndex = new Map(left.map((id, index) => [id, index]));
    const rightIndex = new Map(right.map((id, index) => [id, index]));
    const pairs: Array<[number, number]> = [];
    for (const id of left) {
      for (const other of adjacent.get(id) ?? []) {
        if (columnOf.get(other) !== leftColumn + 1) continue;
        const li = leftIndex.get(id);
        const ri = rightIndex.get(other);
        if (li !== undefined && ri !== undefined) pairs.push([li, ri]);
      }
    }
    pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let count = 0;
    for (let i = 0; i < pairs.length; i += 1) {
      for (let j = i + 1; j < pairs.length; j += 1) {
        if (pairs[i][0] < pairs[j][0] && pairs[i][1] > pairs[j][1]) count += 1;
      }
    }
    return count;
  };

  const totalCrossings = (): number => {
    let total = 0;
    for (let column = 0; column < columnCount - 1; column += 1) total += crossingsBetween(column);
    return total;
  };

  let bestScore = totalCrossings();
  let bestOrder = columns.map((column) => [...column]);

  for (let iteration = 0; iteration < MAX_SWEEPS && bestScore > 0; iteration += 1) {
    for (let column = 1; column < columnCount; column += 1) sweep(column, column - 1);
    for (let column = columnCount - 2; column >= 0; column -= 1) sweep(column, column + 1);
    const score = totalCrossings();
    if (score < bestScore) {
      bestScore = score;
      bestOrder = columns.map((column) => [...column]);
    }
  }

  const maxRows = Math.max(...bestOrder.map((column) => column.length), 1);
  const contentHeight = maxRows * NODE_HEIGHT + (maxRows - 1) * ROW_GAP;
  const positions: Record<string, { x: number; y: number }> = {};
  const nodeColumns: Record<string, number> = {};

  bestOrder.forEach((ids, column) => {
    if (ids.length === 0) return;
    const columnHeight = ids.length * NODE_HEIGHT + (ids.length - 1) * ROW_GAP;
    // Centre shorter columns vertically so the flow reads like a balanced left-to-right fan.
    const top = PADDING + (contentHeight - columnHeight) / 2;
    const x = PADDING + column * (NODE_WIDTH + COLUMN_GAP);
    ids.forEach((id, row) => {
      positions[id] = { x, y: top + row * (NODE_HEIGHT + ROW_GAP) };
      nodeColumns[id] = column;
    });
  });

  return {
    positions,
    columns: nodeColumns,
    width: PADDING * 2 + columnCount * NODE_WIDTH + (columnCount - 1) * COLUMN_GAP,
    height: contentHeight + PADDING * 2,
  };
}
