import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Crosshair,
  Scissors,
  Target,
  X,
} from 'lucide-react';
import {
  NODE_TYPE_META,
  SENSITIVITY_META,
  edgeTypeLabel,
  nodeAccent,
} from '../../lib/presentation';
import type { EdgeType, Finding, GraphEdge, GraphNode, NodeType } from '../../lib/types';
import { pluralize } from '../../lib/utils';
import { FindingDetail } from '../FindingDetail';
import { FindingListItem } from '../FindingListItem';
import { Button, EmptyState, Notice, SensitivityBadge } from '../ui';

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
      className="-mr-1 -mt-1 rounded-lg p-1.5 text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200"
      aria-label="Clear selection"
      title="Clear selection"
    >
      <X className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Node inspector                                                             */
/* -------------------------------------------------------------------------- */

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
  const ArrowIcon = direction === 'out' ? ArrowRight : ArrowLeft;
  return (
    <button
      type="button"
      onClick={onSelect}
      title={`${edge.source} → ${edge.target} (${edge.edgeType})`}
      className="group flex w-full items-center gap-2 rounded-lg border border-white/[0.05] bg-white/[0.02] px-2.5 py-2 text-left transition hover:border-accent-400/30 hover:bg-white/[0.045]"
    >
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-white/[0.06] bg-white/[0.03] text-slate-400">
        <ArrowIcon className="h-3 w-3" aria-hidden="true" />
      </span>
      <span className="shrink-0 rounded border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-slate-300">
        {edge.edgeType}
      </span>
      <span className="min-w-0 flex-1 truncate text-[12px] text-slate-200">
        {neighbor ? neighbor.label : edge.source === edge.target ? edge.source : direction === 'out' ? edge.target : edge.source}
      </span>
      {edge.source === edge.target ? (
        <span className="shrink-0 font-mono text-[9px] uppercase tracking-wider text-amber-300/80">loop</span>
      ) : null}
      <span className="shrink-0 font-mono text-[9.5px] text-slate-500">#{edge.id}</span>
    </button>
  );
}

function NodeInspector({
  node,
  findings,
  visibleEdges,
  nodeById,
  onSelectEdge,
  onSelectFinding,
  onClearSelection,
}: {
  node: GraphNode;
  findings: Finding[];
  visibleEdges: GraphEdge[];
  nodeById: Map<string, GraphNode>;
  onSelectEdge: (edge: GraphEdge) => void;
  onSelectFinding: (finding: Finding) => void;
  onClearSelection: () => void;
}) {
  const meta = NODE_TYPE_META[node.nodeType];
  const Icon = meta.icon;
  const accent = nodeAccent(node);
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
  const neighbourOf = (edge: GraphEdge, direction: 'out' | 'in') =>
    direction === 'out' ? edge.target : edge.source;

  return (
    <div className="space-y-4 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="eyebrow pt-1">Node details</div>
        <ClearSelectionButton onClick={onClearSelection} />
      </div>

      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.06]"
          style={{ backgroundColor: `${accent}1c`, color: accent }}
          aria-hidden="true"
        >
          <Icon className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-[17px] font-semibold leading-snug tracking-tight text-white">
            {node.label}
          </h2>
          <div className="mt-1 break-all font-mono text-[11px] text-slate-500">{node.externalId}</div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium"
              style={{ backgroundColor: `${accent}14`, borderColor: `${accent}3d`, color: accent }}
            >
              {meta.label}
            </span>
            {showSensitivity ? <SensitivityBadge sensitivity={node.sensitivity} /> : null}
          </div>
        </div>
      </div>

      <p className="text-[12.5px] leading-relaxed text-slate-400">{NODE_TYPE_HINT[node.nodeType]}</p>

      <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.06]">
        {[
          { label: 'Outgoing', value: outgoing.length },
          { label: 'Incoming', value: incoming.length },
          { label: 'Findings', value: related.length },
        ].map((stat) => (
          <div key={stat.label} className="min-w-0 bg-ink-900/70 px-3 py-2.5">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-slate-500">
              {stat.label}
            </div>
            <div className="mt-1 font-mono text-[19px] font-medium leading-none text-white">
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      {sensitiveSink ? (
        <div className="flex items-start gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-[11.5px] leading-relaxed text-slate-400">
          <Target className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" aria-hidden="true" />
          <span>
            <span className="font-medium text-slate-200">
              {SENSITIVITY_META[node.sensitivity].label} sensitivity
            </span>{' '}
            marks this {node.nodeType === 'ROLE' ? 'role' : 'resource'} as an escalation sink — any identity
            with a directed path to it produces a finding.
          </span>
        </div>
      ) : null}

      <section>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-slate-400">
            Connections
          </h3>
          <span className="font-mono text-[10px] text-slate-500">{outgoing.length + incoming.length}</span>
        </div>
        <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
          Select an edge to inspect its meaning or remove it in a what-if.
        </p>
        {outgoing.length + incoming.length === 0 ? (
          <p className="mt-2.5 rounded-xl border border-dashed border-white/[0.08] px-3 py-3 text-[12px] text-slate-500">
            No visible edges touch this node.
          </p>
        ) : (
          <div className="mt-2.5 max-h-[260px] space-y-1 overflow-y-auto pr-1">
            {outgoing.map((edge) => (
              <EdgeRow
                key={`out-${edge.id}`}
                edge={edge}
                direction="out"
                neighbor={nodeById.get(neighbourOf(edge, 'out'))}
                onSelect={() => onSelectEdge(edge)}
              />
            ))}
            {incoming.map((edge) => (
              <EdgeRow
                key={`in-${edge.id}`}
                edge={edge}
                direction="in"
                neighbor={nodeById.get(neighbourOf(edge, 'in'))}
                onSelect={() => onSelectEdge(edge)}
              />
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-slate-400">
            Related findings
          </h3>
          <span className="font-mono text-[10px] text-slate-500">{related.length}</span>
        </div>
        <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
          Every proof whose path traverses this node.
        </p>
        {related.length === 0 ? (
          <p className="mt-2.5 rounded-xl border border-dashed border-white/[0.08] px-3 py-3 text-[12px] text-slate-500">
            No findings pass through this node.
          </p>
        ) : (
          <div className="mt-2.5 max-h-[300px] space-y-1.5 overflow-y-auto pr-1">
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
      <div className="rounded-xl border border-white/[0.06] bg-ink-900/60 px-3 py-2.5 font-mono text-[11px] text-slate-400">
        {externalId}
      </div>
    );
  }
  const meta = NODE_TYPE_META[node.nodeType];
  const Icon = meta.icon;
  const accent = nodeAccent(node);
  return (
    <button
      type="button"
      onClick={onClick}
      title={`Inspect ${node.label}`}
      className="group flex w-full items-center gap-2.5 rounded-xl border border-white/[0.06] bg-ink-900/60 px-3 py-2.5 text-left transition hover:border-accent-400/30 hover:bg-ink-800/70"
    >
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
        style={{ backgroundColor: `${accent}1c`, color: accent }}
        aria-hidden="true"
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px] font-medium text-slate-100">{node.label}</div>
        <div className="truncate font-mono text-[10px] text-slate-500">{node.externalId}</div>
      </div>
      <span className="shrink-0 rounded-md border border-white/[0.06] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-slate-400">
        {meta.label}
      </span>
    </button>
  );
}

function EdgeInspector({
  edge,
  nodeById,
  simulated,
  onSelectNode,
  onRemoveEdge,
  onClearSelection,
}: {
  edge: GraphEdge;
  nodeById: Map<string, GraphNode>;
  simulated: boolean;
  onSelectNode: (externalId: string) => void;
  onRemoveEdge: (edge: GraphEdge) => void;
  onClearSelection: () => void;
}) {
  const source = nodeById.get(edge.source);
  const target = nodeById.get(edge.target);
  return (
    <div className="space-y-4 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="eyebrow pt-1">Edge details</div>
        <ClearSelectionButton onClick={onClearSelection} />
      </div>

      <div className="space-y-1.5">
        <NodeMini node={source} externalId={edge.source} onClick={() => onSelectNode(edge.source)} />
        <div className="flex items-center gap-2.5 py-0.5 pl-4">
          <span className="flex h-6 w-6 items-center justify-center text-accent-300/80">
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="rounded-md border border-accent-400/25 bg-accent-400/10 px-2 py-0.5 font-mono text-[10px] font-medium tracking-wider text-accent-200">
            {edge.edgeType}
          </span>
          <span className="text-[11.5px] text-slate-500">{edgeTypeLabel(edge.edgeType)}</span>
        </div>
        <NodeMini node={target} externalId={edge.target} onClick={() => onSelectNode(edge.target)} />
      </div>

      <p className="text-[12.5px] leading-relaxed text-slate-400">{EDGE_MEANING[edge.edgeType]}</p>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.06]">
        <div className="min-w-0 bg-ink-900/70 px-3.5 py-2.5">
          <div className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">Edge ID</div>
          <div className="mt-0.5 font-mono text-[12px] font-medium text-slate-100">#{edge.id}</div>
        </div>
        <div className="min-w-0 bg-ink-900/70 px-3.5 py-2.5">
          <div className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">Type</div>
          <div className="mt-0.5 truncate font-mono text-[12px] font-medium text-slate-100">
            {edge.edgeType}
          </div>
        </div>
        <div className="col-span-2 min-w-0 bg-ink-900/70 px-3.5 py-2.5">
          <div className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">
            Direction
          </div>
          <div className="mt-0.5 truncate font-mono text-[11px] text-slate-300">
            {edge.source} <span className="text-slate-600">→</span> {edge.target}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-rose-400/20 bg-rose-500/[0.05] p-3.5">
        <div className="text-[12.5px] font-semibold text-rose-100">Test removing this edge</div>
        <p className="mt-1 text-[11.5px] leading-relaxed text-rose-100/70">
          {simulated
            ? 'Add this edge to the active what-if simulation. The analyzer re-runs immediately on the modified graph.'
            : 'The analyzer re-runs BFS, Tarjan SCC, DFS and the shadow-admin check on the graph without this edge. Nothing is saved.'}
        </p>
        <Button
          variant="danger"
          size="sm"
          icon={Scissors}
          className="mt-3 w-full"
          onClick={() => onRemoveEdge(edge)}
        >
          Remove edge in what-if
        </Button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Details tab wrapper                                                        */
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
}: GraphInspectorProps) {
  if (finding) {
    const introduced = simulated && introducedKeys.has(finding.key);
    return (
      <div className="p-4 sm:p-5">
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
        onSelectNode={onSelectNode}
        onRemoveEdge={onRemoveEdge}
        onClearSelection={onClearSelection}
      />
    );
  }

  return (
    <EmptyState
      icon={Crosshair}
      title="Nothing selected"
      description={
        <>
          Click a node or an edge on the graph, or pick a finding, to inspect its details here. You can also{' '}
          {pluralize(findings.length, 'finding')} from the Findings tab.
        </>
      }
      className="border-0 bg-transparent py-12 shadow-none"
    />
  );
}
