import { ArrowRight, Scissors, X } from 'lucide-react';
import {
  NODE_TYPE_META,
  SENSITIVITY_META,
  edgeTypeLabel,
} from '../../lib/presentation';
import type {
  BlastRadiusChange,
  BlastRadiusEntry,
  EdgeType,
  Finding,
  GraphEdge,
  GraphNode,
  NodeType,
  SimulationResponse,
} from '../../lib/types';
import { cn, pluralize } from '../../lib/utils';
import { FindingDetail } from '../FindingDetail';
import { FindingListItem } from '../FindingListItem';
import { Button, EmptyState, Notice, SensitivityBadge } from '../ui';
import { NODE_TYPE_ICON } from './nodeIcons';

const NODE_TYPE_HINT: Record<NodeType, string> = {
  USER: 'A human or service identity. Every escalation path starts from a USER node.',
  GROUP: 'A collection of identities or nested groups. Membership flows along MEMBER_OF edges.',
  ROLE: 'A permission bundle. ASSUMES edges let one role inherit another; GRANTS edges attach policies.',
  POLICY: 'A capability definition. It grants access to resources through CAN_* edges.',
  RESOURCE: 'A protected asset. HIGH and CRITICAL resources are audited as escalation sinks.',
};

const EDGE_MEANING: Record<EdgeType, string> = {
  MEMBER_OF: 'The source identity or group inherits every permission granted to the target group.',
  ASSUMES: 'The source role can step into the target role and inherit its effective permissions.',
  GRANTS: 'The source role grants the capabilities defined by the target policy.',
  CAN_READ: 'The source policy or role grants read access to the target resource.',
  CAN_WRITE: 'The source policy or role grants write access to the target resource.',
  CAN_DELETE: 'The source policy or role grants delete access to the target resource.',
  CAN_ADMIN: 'The source policy or role grants full administrative control over the target resource.',
};

function ClearSelectionButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-mr-1 -mt-1 rounded p-1.5 text-ink-400 transition-colors hover:bg-mist hover:text-ink-950"
      aria-label="Clear selection"
      title="Clear selection"
    >
      <X className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
}

function InspectorHeader({
  eyebrow,
  onClear,
}: {
  eyebrow: string;
  onClear: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="font-mono text-[9.5px] font-medium uppercase tracking-[0.16em] text-ink-500">
        {eyebrow}
      </div>
      <ClearSelectionButton onClick={onClear} />
    </div>
  );
}

function signed(value: number): string {
  if (value > 0) return `+${value}`;
  if (value < 0) return `−${Math.abs(value)}`;
  return '0';
}

/* -------------------------------------------------------------------------- */
/* Node inspector                                                             */
/* -------------------------------------------------------------------------- */

function localBlast(
  nodeId: string,
  visibleEdges: GraphEdge[],
  nodeById: Map<string, GraphNode>,
): { reachableResources: number; criticalResources: number; reachableRoles: number } {
  const outgoing = new Map<string, GraphEdge[]>();
  for (const edge of visibleEdges) {
    const list = outgoing.get(edge.source);
    if (list) list.push(edge);
    else outgoing.set(edge.source, [edge]);
  }
  const visited = new Set<string>([nodeId]);
  const queue = [nodeId];
  let reachableResources = 0;
  let criticalResources = 0;
  let reachableRoles = 0;
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const edge of outgoing.get(current) ?? []) {
      if (visited.has(edge.target)) continue;
      visited.add(edge.target);
      queue.push(edge.target);
      const target = nodeById.get(edge.target);
      if (!target) continue;
      if (target.nodeType === 'RESOURCE') {
        reachableResources += 1;
        if (target.sensitivity === 'CRITICAL') criticalResources += 1;
      } else if (target.nodeType === 'ROLE') {
        reachableRoles += 1;
      }
    }
  }
  return { reachableResources, criticalResources, reachableRoles };
}

function EdgeRow({
  edge,
  direction,
  neighbor,
  onSelect,
}: {
  edge: GraphEdge;
  direction: 'out' | 'in';
  neighbor: GraphNode | undefined;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      title={`${edge.source} → ${edge.target} (${edge.edgeType})`}
      className="group flex w-full items-center gap-2 rounded-md border border-line bg-canvas px-2 py-1.5 text-left transition-colors hover:border-line-strong hover:bg-raised"
    >
      <span
        className="w-3 shrink-0 text-center font-mono text-[11px] leading-none text-ink-400 transition-colors group-hover:text-ink-800"
        aria-hidden="true"
      >
        {direction === 'out' ? '→' : '←'}
      </span>
      <span className="shrink-0 rounded border border-line bg-raised px-1.5 py-0.5 font-mono text-[8.5px] font-medium uppercase tracking-[0.04em] text-ink-600">
        {edge.edgeType}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[11.5px] font-medium leading-tight text-ink-800">
          {neighbor ? neighbor.label : direction === 'out' ? edge.target : edge.source}
        </span>
        <span className="mt-0.5 block truncate font-mono text-[9px] leading-tight text-ink-500">
          {neighbor ? neighbor.externalId : direction === 'out' ? edge.target : edge.source}
        </span>
      </span>
      <span className="shrink-0 font-mono text-[9px] text-ink-400">#{edge.id}</span>
    </button>
  );
}

function RelationshipSection({
  title,
  edges,
  direction,
  nodeById,
  onSelectEdge,
}: {
  title: string;
  edges: GraphEdge[];
  direction: 'out' | 'in';
  nodeById: Map<string, GraphNode>;
  onSelectEdge: (edge: GraphEdge) => void;
}) {
  return (
    <section>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ink-500">
          {title}
        </h3>
        <span className="font-mono text-[9.5px] text-ink-400">{edges.length}</span>
      </div>
      {edges.length === 0 ? (
        <p className="mt-2 rounded-md border border-dashed border-line px-2.5 py-2 text-[11px] text-ink-400">
          No visible edges.
        </p>
      ) : (
        <div className="mt-2 max-h-[180px] space-y-1 overflow-y-auto pr-0.5">
          {edges.map((edge) => (
            <EdgeRow
              key={`${direction}-${edge.id}`}
              edge={edge}
              direction={direction}
              neighbor={nodeById.get(direction === 'out' ? edge.target : edge.source)}
              onSelect={() => onSelectEdge(edge)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function NodeInspector({
  node,
  findings,
  visibleEdges,
  nodeById,
  blastEntry,
  blastScoreMax,
  blastChange,
  simulated,
  onSelectEdge,
  onSelectFinding,
  onClearSelection,
}: {
  node: GraphNode;
  findings: Finding[];
  visibleEdges: GraphEdge[];
  nodeById: Map<string, GraphNode>;
  blastEntry?: BlastRadiusEntry | null;
  blastScoreMax: number;
  blastChange?: BlastRadiusChange | null;
  simulated: boolean;
  onSelectEdge: (edge: GraphEdge) => void;
  onSelectFinding: (finding: Finding) => void;
  onClearSelection: () => void;
}) {
  const meta = NODE_TYPE_META[node.nodeType];
  const Icon = NODE_TYPE_ICON[node.nodeType];
  const showSensitivity = node.nodeType !== 'USER' && node.nodeType !== 'GROUP';
  const outgoing = visibleEdges.filter((edge) => edge.source === node.externalId);
  const incoming = visibleEdges.filter(
    (edge) => edge.target === node.externalId && edge.source !== node.externalId,
  );
  const related = findings.filter((finding) =>
    finding.path.nodes.some((pathNode) => pathNode.externalId === node.externalId),
  );
  const sensitiveSink =
    (node.nodeType === 'ROLE' || node.nodeType === 'RESOURCE') &&
    (node.sensitivity === 'HIGH' || node.sensitivity === 'CRITICAL');
  const local = localBlast(node.externalId, visibleEdges, nodeById);
  const reachableResources = blastEntry ? blastEntry.reachableResources : local.reachableResources;
  const criticalResources = blastEntry ? blastEntry.criticalResources : local.criticalResources;
  const reachableRoles = blastEntry ? blastEntry.reachableRoles : local.reachableRoles;
  const score = criticalResources * 3 + reachableResources + reachableRoles;
  const scorePercent =
    blastScoreMax > 0 ? Math.max(score > 0 ? 4 : 0, Math.min(100, (score / blastScoreMax) * 100)) : 0;

  return (
    <div className="space-y-5 p-4">
      <InspectorHeader eyebrow="Node inspector" onClear={onClearSelection} />

      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-line bg-raised"
          style={{ color: meta.color }}
          aria-hidden="true"
        >
          <Icon className="h-5 w-5" strokeWidth={1.8} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-[16px] font-semibold leading-snug tracking-[-0.02em] text-ink-950">
            {node.label}
          </h2>
          <div className="mt-1 break-all font-mono text-[10.5px] text-ink-500">{node.externalId}</div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded border border-line bg-raised px-1.5 py-0.5 text-[10px] font-medium text-ink-700">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.color }} aria-hidden="true" />
              {meta.label}
            </span>
            {showSensitivity ? <SensitivityBadge sensitivity={node.sensitivity} /> : null}
          </div>
        </div>
      </div>

      <section className="rounded-md border border-line bg-raised/50 p-3" data-testid="blast-radius">
        <div className="flex items-end justify-between gap-2">
          <div>
            <div className="font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-ink-500">
              Blast-radius score
            </div>
            <div className="mt-1 font-mono text-[26px] font-semibold leading-none tracking-[-0.03em] text-ink-950">
              {score}
            </div>
          </div>
          <div className="text-right font-mono text-[9px] uppercase tracking-[0.08em] text-ink-500">
            <div>{reachableResources} resources</div>
            <div className={cn('mt-1', criticalResources > 0 ? 'text-critical' : 'text-ink-500')}>
              {criticalResources} critical
            </div>
          </div>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-mist">
          <div
            className={cn(
              'h-full rounded-full transition-all duration-300',
              criticalResources > 0 ? 'bg-critical' : 'bg-ink-500',
            )}
            style={{ width: `${scorePercent}%` }}
          />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-2.5">
          {[
            { label: 'Resources', value: reachableResources },
            { label: 'Critical', value: criticalResources, tone: criticalResources > 0 },
            { label: 'Roles', value: reachableRoles },
          ].map((stat) => (
            <div key={stat.label}>
              <div className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                {stat.label}
              </div>
              <div
                className={cn(
                  'mt-0.5 font-mono text-[14px] font-semibold leading-none',
                  stat.tone ? 'text-critical' : 'text-ink-900',
                )}
              >
                {stat.value}
              </div>
            </div>
          ))}
        </div>
        {blastChange && simulated && blastChange.deltaResources !== 0 ? (
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-2.5 font-mono text-[10px]">
            <span className="uppercase tracking-[0.08em] text-ink-500">Simulated shift</span>
            <span className="text-ink-700">
              {blastChange.beforeResources} → {blastChange.afterResources} resources{' '}
              <span
                className={cn(
                  'font-semibold',
                  blastChange.deltaResources < 0 ? 'text-safe' : 'text-critical',
                )}
              >
                ({signed(blastChange.deltaResources)})
              </span>
            </span>
          </div>
        ) : null}
      </section>

      <p className="text-[11.5px] leading-relaxed text-ink-500">{NODE_TYPE_HINT[node.nodeType]}</p>

      {sensitiveSink ? (
        <div className="rounded-md border border-line border-l-2 border-l-critical bg-critical/5 px-3 py-2.5 text-[11px] leading-relaxed text-ink-600">
          <span className="font-semibold text-ink-900">
            {SENSITIVITY_META[node.sensitivity].label} sensitivity
          </span>{' '}
          marks this {node.nodeType === 'ROLE' ? 'role' : 'resource'} as an escalation sink — any identity
          with a directed path to it produces a finding.
        </div>
      ) : null}

      <RelationshipSection
        title="Outgoing relationships"
        edges={outgoing}
        direction="out"
        nodeById={nodeById}
        onSelectEdge={onSelectEdge}
      />
      <RelationshipSection
        title="Incoming relationships"
        edges={incoming}
        direction="in"
        nodeById={nodeById}
        onSelectEdge={onSelectEdge}
      />

      <section>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ink-500">
            Related findings
          </h3>
          <span className="font-mono text-[9.5px] text-ink-400">{related.length}</span>
        </div>
        {related.length === 0 ? (
          <p className="mt-2 rounded-md border border-dashed border-line px-2.5 py-2.5 text-[11.5px] text-ink-400">
            No findings pass through this node.
          </p>
        ) : (
          <div className="mt-2 max-h-[260px] space-y-1 overflow-y-auto pr-0.5">
            {related.map((finding) => (
              <FindingListItem
                key={finding.key}
                finding={finding}
                density="compact"
                onClick={() => onSelectFinding(finding)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Edge inspector                                                             */
/* -------------------------------------------------------------------------- */

function NodeMini({
  node,
  externalId,
  onClick,
}: {
  node: GraphNode | undefined;
  externalId: string;
  onClick: () => void;
}) {
  if (!node) {
    return (
      <div className="rounded-md border border-line bg-canvas px-3 py-2 font-mono text-[11px] text-ink-500">
        {externalId}
      </div>
    );
  }
  const meta = NODE_TYPE_META[node.nodeType];
  const Icon = NODE_TYPE_ICON[node.nodeType];
  return (
    <button
      type="button"
      onClick={onClick}
      title={`Inspect ${node.label}`}
      className="group flex w-full items-center gap-2.5 rounded-md border border-line bg-canvas px-2.5 py-2 text-left transition-colors hover:border-line-strong hover:bg-raised"
    >
      <span
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-line bg-raised"
        style={{ color: meta.color }}
        aria-hidden="true"
      >
        <Icon className="h-3.5 w-3.5" strokeWidth={1.8} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12px] font-medium text-ink-950">{node.label}</div>
        <div className="truncate font-mono text-[9.5px] text-ink-500">{node.externalId}</div>
      </div>
      <span
        className="shrink-0 font-mono text-[8px] font-semibold uppercase tracking-[0.06em]"
        style={{ color: meta.color }}
      >
        {meta.code}
      </span>
    </button>
  );
}

function DeltaStat({
  label,
  before,
  after,
}: {
  label: string;
  before: number;
  after: number;
}) {
  const delta = after - before;
  return (
    <div className="min-w-0 rounded-md border border-line bg-paper px-2 py-1.5">
      <div className="flex items-center justify-between gap-1">
        <span className="truncate font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500">
          {label}
        </span>
        <span
          className={cn(
            'shrink-0 font-mono text-[9px] font-semibold leading-none',
            delta === 0 ? 'text-ink-500' : delta < 0 ? 'text-safe' : 'text-critical',
          )}
        >
          {signed(delta)}
        </span>
      </div>
      <div className="mt-1 flex items-baseline gap-1 font-mono leading-none">
        <span className="text-[11px] text-ink-500">{before}</span>
        <span className="text-[9px] text-ink-300" aria-hidden="true">
          →
        </span>
        <span className="text-[15px] font-semibold text-ink-950">{after}</span>
      </div>
    </div>
  );
}

function EdgeSimulationPanel({
  edge,
  simulated,
  isEdgeRemoved,
  simulation,
  loading,
  error,
  onRemoveEdge,
  onRestoreEdge,
  onRetry,
}: {
  edge: GraphEdge;
  simulated: boolean;
  isEdgeRemoved: boolean;
  simulation: SimulationResponse | undefined;
  loading: boolean;
  error: string | null;
  onRemoveEdge: (edge: GraphEdge) => void;
  onRestoreEdge?: (edgeId: number) => void;
  onRetry?: () => void;
}) {
  return (
    <div
      className={cn(
        'rounded-md border p-3.5',
        isEdgeRemoved ? 'border-critical/35 bg-critical/5' : 'border-line bg-raised/50',
      )}
      data-testid="edge-simulation-panel"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="text-[12.5px] font-semibold tracking-[-0.01em] text-ink-950">
          Simulate Removing Edge
        </div>
        {isEdgeRemoved ? (
          <span className="rounded border border-critical/40 bg-critical/10 px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase tracking-[0.08em] text-critical">
            Removed
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-[11.5px] leading-relaxed text-ink-500">
        {isEdgeRemoved
          ? 'This edge is hidden from the simulated graph. The analyzer re-ran BFS, Tarjan SCC, DFS and the shadow-admin check without it. Nothing is saved.'
          : simulated
            ? 'Add this edge to the active what-if simulation. The analyzer re-runs immediately on the modified graph.'
            : 'The analyzer re-runs BFS, Tarjan SCC, DFS and the shadow-admin check on the graph without this edge. Nothing is saved.'}
      </p>

      {!isEdgeRemoved ? (
        <Button
          variant="danger"
          size="sm"
          icon={Scissors}
          className="mt-3 w-full border-critical/60 bg-critical/15 py-2 text-[12px] font-semibold hover:border-critical/70 hover:bg-critical/20"
          onClick={() => onRemoveEdge(edge)}
        >
          Simulate Removing Edge
        </Button>
      ) : (
        <div className="mt-3" aria-live="polite">
          {loading ? (
            <div className="rounded-md border border-line bg-canvas p-3" role="status" aria-live="polite">
              <span className="sr-only">Re-running analyzer on the modified graph…</span>
              <div aria-hidden="true">
                <div className="skeleton h-2.5 w-40 rounded" />
                <div className="mt-3 grid grid-cols-2 gap-1.5">
                  {[0, 1, 2, 3].map((index) => (
                    <div key={index} className="skeleton h-11 rounded-md" />
                  ))}
                </div>
              </div>
            </div>
          ) : error ? (
            <Notice
              tone="error"
              title="Simulation failed"
              action={
                onRetry ? (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="rounded border border-line-strong bg-raised px-2 py-1 text-[10.5px] font-medium text-ink-900 transition-colors hover:bg-mist"
                  >
                    Retry
                  </button>
                ) : undefined
              }
            >
              {error}
            </Notice>
          ) : simulation ? (
            <div className="rounded-md border border-line bg-canvas p-2.5" data-testid="edge-sim-delta">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[8.5px] font-medium uppercase tracking-[0.12em] text-ink-500">
                  Before → after
                </span>
                <span className="font-mono text-[8.5px] text-ink-400">in memory</span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <DeltaStat
                  label="Findings"
                  before={simulation.baseline.totalFindings}
                  after={simulation.simulated.totalFindings}
                />
                <DeltaStat
                  label="Critical"
                  before={simulation.baseline.criticalFindings}
                  after={simulation.simulated.criticalFindings}
                />
                <DeltaStat
                  label="Paths"
                  before={simulation.baseline.escalationPaths}
                  after={simulation.simulated.escalationPaths}
                />
                <DeltaStat
                  label="Cycles"
                  before={simulation.baseline.cycles}
                  after={simulation.simulated.cycles}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-2 font-mono text-[9.5px]">
                <span className="text-safe">
                  −{simulation.resolvedFindings.length} resolved
                </span>
                <span
                  className={
                    simulation.introducedFindings.length > 0
                      ? 'font-semibold text-critical'
                      : 'text-ink-500'
                  }
                >
                  +{simulation.introducedFindings.length} introduced
                </span>
                <span className="ml-auto text-ink-500">
                  {pluralize(simulation.persistingFindingCount, 'finding')} persist
                </span>
              </div>
            </div>
          ) : null}

          {onRestoreEdge ? (
            <Button
              variant="secondary"
              size="sm"
              className="mt-2.5 w-full"
              onClick={() => onRestoreEdge(edge.id)}
            >
              Restore edge to simulation
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

function EdgeInspector({
  edge,
  nodeById,
  simulated,
  isEdgeRemoved,
  simulation,
  simulationLoading,
  simulationError,
  onSelectNode,
  onRemoveEdge,
  onRestoreEdge,
  onRetrySimulation,
  onClearSelection,
}: {
  edge: GraphEdge;
  nodeById: Map<string, GraphNode>;
  simulated: boolean;
  isEdgeRemoved: boolean;
  simulation: SimulationResponse | undefined;
  simulationLoading: boolean;
  simulationError: string | null;
  onSelectNode: (externalId: string) => void;
  onRemoveEdge: (edge: GraphEdge) => void;
  onRestoreEdge?: (edgeId: number) => void;
  onRetrySimulation?: () => void;
  onClearSelection: () => void;
}) {
  const source = nodeById.get(edge.source);
  const target = nodeById.get(edge.target);
  return (
    <div className="space-y-4 p-4">
      <InspectorHeader eyebrow="Edge inspector" onClear={onClearSelection} />

      <div className="space-y-1.5">
        <NodeMini node={source} externalId={edge.source} onClick={() => onSelectNode(edge.source)} />
        <div className="flex items-center gap-2 py-0.5 pl-2">
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-400" aria-hidden="true" />
          <span className="rounded border border-line-strong bg-mist px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.06em] text-ink-800">
            {edge.edgeType}
          </span>
          <span className="truncate text-[11px] text-ink-500">{edgeTypeLabel(edge.edgeType)}</span>
        </div>
        <NodeMini node={target} externalId={edge.target} onClick={() => onSelectNode(edge.target)} />
      </div>

      <p className="text-[11.5px] leading-relaxed text-ink-500">{EDGE_MEANING[edge.edgeType]}</p>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line">
        <div className="min-w-0 bg-paper px-3 py-2.5">
          <div className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">Edge ID</div>
          <div className="mt-0.5 font-mono text-[11.5px] font-medium text-ink-900">#{edge.id}</div>
        </div>
        <div className="min-w-0 bg-paper px-3 py-2.5">
          <div className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">Type</div>
          <div className="mt-0.5 truncate font-mono text-[11.5px] font-medium text-ink-900">
            {edge.edgeType}
          </div>
        </div>
        <div className="col-span-2 min-w-0 bg-paper px-3 py-2.5">
          <div className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
            Direction
          </div>
          <div className="mt-0.5 break-all font-mono text-[10px] text-ink-600">
            {edge.source} <span className="text-ink-400">→</span> {edge.target}
          </div>
        </div>
      </div>

      <EdgeSimulationPanel
        edge={edge}
        simulated={simulated}
        isEdgeRemoved={isEdgeRemoved}
        simulation={simulation}
        loading={simulationLoading}
        error={simulationError}
        onRemoveEdge={onRemoveEdge}
        onRestoreEdge={onRestoreEdge}
        onRetry={onRetrySimulation}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Details wrapper                                                            */
/* -------------------------------------------------------------------------- */

interface GraphInspectorProps {
  finding: Finding | null;
  node: GraphNode | null;
  edge: GraphEdge | null;
  findings: Finding[];
  visibleEdges: GraphEdge[];
  nodeById: Map<string, GraphNode>;
  simulated: boolean;
  introducedKeys: Set<string>;
  onBackToFindings: () => void;
  onClearSelection: () => void;
  onSelectFinding: (finding: Finding) => void;
  onSelectNode: (externalId: string) => void;
  onSelectEdge: (edge: GraphEdge) => void;
  onRemoveEdge: (edge: GraphEdge) => void;
  blastEntry?: BlastRadiusEntry | null;
  blastScoreMax?: number;
  blastChange?: BlastRadiusChange | null;
  simulation?: SimulationResponse;
  simulationLoading?: boolean;
  simulationError?: string | null;
  isEdgeRemoved?: boolean;
  onRestoreEdge?: (edgeId: number) => void;
  onRetrySimulation?: () => void;
}

function ProofBreadcrumb({ finding }: { finding: Finding }) {
  return (
    <div
      className="rounded-md border border-line bg-canvas px-2.5 py-2"
      data-testid="proof-breadcrumb"
    >
      <div className="mb-1.5 font-mono text-[8.5px] font-medium uppercase tracking-[0.14em] text-ink-500">
        Proof path
      </div>
      <div className="break-words font-mono text-[10px] leading-relaxed text-ink-700">
        {finding.path.nodes.map((node, index) => (
          <span key={`${node.externalId}-${index}`}>
            {index > 0 ? (
              <span className="mx-1 text-ink-400" aria-hidden="true">
                →
              </span>
            ) : null}
            <span
              className={cn(
                index === 0 || index === finding.path.nodes.length - 1
                  ? 'font-semibold text-ink-950'
                  : undefined,
              )}
            >
              {node.externalId}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function GraphInspector({
  finding,
  node,
  edge,
  findings,
  visibleEdges,
  nodeById,
  simulated,
  introducedKeys,
  onBackToFindings,
  onClearSelection,
  onSelectFinding,
  onSelectNode,
  onSelectEdge,
  onRemoveEdge,
  blastEntry,
  blastScoreMax = 0,
  blastChange,
  simulation,
  simulationLoading = false,
  simulationError = null,
  isEdgeRemoved = false,
  onRestoreEdge,
  onRetrySimulation,
}: GraphInspectorProps) {
  if (finding) {
    const introduced = simulated && introducedKeys.has(finding.key);
    return (
      <div className="space-y-3 p-4">
        <InspectorHeader eyebrow="Finding inspector" onClear={onClearSelection} />
        <ProofBreadcrumb finding={finding} />
        <FindingDetail
          finding={finding}
          onBack={onBackToFindings}
          onNodeClick={onSelectNode}
          contextNote={
            introduced ? (
              <Notice tone="warning" title="Introduced by this what-if">
                This finding does not exist in the saved snapshot — it only appears on the simulated graph.
                Select another edge or reset the simulation to go back.
              </Notice>
            ) : undefined
          }
        />
      </div>
    );
  }

  if (node) {
    return (
      <NodeInspector
        key={node.externalId}
        node={node}
        findings={findings}
        visibleEdges={visibleEdges}
        nodeById={nodeById}
        blastEntry={blastEntry}
        blastScoreMax={blastScoreMax}
        blastChange={blastChange}
        simulated={simulated}
        onSelectEdge={onSelectEdge}
        onSelectFinding={onSelectFinding}
        onClearSelection={onClearSelection}
      />
    );
  }

  if (edge) {
    return (
      <EdgeInspector
        key={edge.id}
        edge={edge}
        nodeById={nodeById}
        simulated={simulated}
        isEdgeRemoved={isEdgeRemoved}
        simulation={simulation}
        simulationLoading={simulationLoading}
        simulationError={simulationError}
        onSelectNode={onSelectNode}
        onRemoveEdge={onRemoveEdge}
        onRestoreEdge={onRestoreEdge}
        onRetrySimulation={onRetrySimulation}
        onClearSelection={onClearSelection}
      />
    );
  }

  return (
    <div className="space-y-3 p-4">
      <InspectorHeader eyebrow="Inspector" onClear={onClearSelection} />
      <EmptyState
        title="Nothing selected"
        description={
          <>
            Click a node or an edge on the graph, or pick a finding, to inspect its details here. You can
            also review {pluralize(findings.length, 'finding')} from the left dock.
          </>
        }
        className="border-0 bg-transparent px-2 py-10"
      />
    </div>
  );
}
