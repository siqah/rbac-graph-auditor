import {
  NODE_TYPE_META,
  SENSITIVITY_META,
  edgeTypeLabel,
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
      className="-mr-1 -mt-1 rounded px-1.5 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-400 transition-colors hover:bg-mist hover:text-ink-800"
      aria-label="Clear selection"
      title="Clear selection"
    >
      ×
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
  return (
    <button
      type="button"
      onClick={onSelect}
      title={`${edge.source} → ${edge.target} (${edge.edgeType})`}
      className="group flex w-full items-center gap-2 rounded border border-line bg-paper px-2.5 py-2 text-left transition-colors hover:border-line-strong hover:bg-raised"
    >
      <span
        className="w-3 shrink-0 text-center font-mono text-[11px] leading-none text-ink-400"
        aria-hidden="true"
      >
        {direction === 'out' ? '→' : '←'}
      </span>
      <span className="shrink-0 rounded-sm border border-line bg-canvas px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.06em] text-ink-700">
        {edge.edgeType}
      </span>
      <span className="min-w-0 flex-1 truncate text-[12px] text-ink-800">
        {neighbor ? neighbor.label : edge.source === edge.target ? edge.source : direction === 'out' ? edge.target : edge.source}
      </span>
      {edge.source === edge.target ? (
        <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-500">loop</span>
      ) : null}
      <span className="shrink-0 font-mono text-[9.5px] text-ink-400">#{edge.id}</span>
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
          className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded border border-line bg-canvas font-mono text-[10px] font-semibold tracking-[0.06em] text-ink-900"
          aria-hidden="true"
        >
          {meta.code}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-[17px] font-semibold leading-snug tracking-[-0.02em] text-ink-950">
            {node.label}
          </h2>
          <div className="mt-1 break-all font-mono text-[11px] text-ink-400">{node.externalId}</div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center rounded-sm border border-line bg-canvas px-2 py-0.5 text-[10.5px] font-medium text-ink-800">
              {meta.label}
            </span>
            {showSensitivity ? <SensitivityBadge sensitivity={node.sensitivity} /> : null}
          </div>
        </div>
      </div>

      <p className="text-[12.5px] leading-relaxed text-ink-500">{NODE_TYPE_HINT[node.nodeType]}</p>

      <div className="grid grid-cols-3 gap-px overflow-hidden rounded border border-line bg-line">
        {[
          { label: 'Outgoing', value: outgoing.length },
          { label: 'Incoming', value: incoming.length },
          { label: 'Findings', value: related.length },
        ].map((stat) => (
          <div key={stat.label} className="min-w-0 bg-paper px-3 py-2.5">
            <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-ink-400">
              {stat.label}
            </div>
            <div className="mt-1 font-mono text-[19px] font-medium leading-none text-ink-950">
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      {sensitiveSink ? (
        <div className="border-l-2 border-ink-950 bg-mist/60 px-3 py-2.5 text-[11.5px] leading-relaxed text-ink-600">
          <span className="font-medium text-ink-900">
            {SENSITIVITY_META[node.sensitivity].label} sensitivity
          </span>{' '}
          marks this {node.nodeType === 'ROLE' ? 'role' : 'resource'} as an escalation sink — any identity
          with a directed path to it produces a finding.
        </div>
      ) : null}

      <section>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ink-500">
            Connections
          </h3>
          <span className="font-mono text-[10px] text-ink-400">{outgoing.length + incoming.length}</span>
        </div>
        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-400">
          Select an edge to inspect its meaning or remove it in a what-if.
        </p>
        {outgoing.length + incoming.length === 0 ? (
          <p className="mt-2.5 rounded border border-dashed border-line px-3 py-3 text-[12px] text-ink-400">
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
          <h3 className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ink-500">
            Related findings
          </h3>
          <span className="font-mono text-[10px] text-ink-400">{related.length}</span>
        </div>
        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-400">
          Every proof whose path traverses this node.
        </p>
        {related.length === 0 ? (
          <p className="mt-2.5 rounded border border-dashed border-line px-3 py-3 text-[12px] text-ink-400">
            No findings pass through this node.
          </p>
        ) : (
          <div className="mt-2.5 max-h-[300px] space-y-1 overflow-y-auto pr-1">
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
      <div className="rounded border border-line bg-paper px-3 py-2.5 font-mono text-[11px] text-ink-500">
        {externalId}
      </div>
    );
  }
  const meta = NODE_TYPE_META[node.nodeType];
  return (
    <button
      type="button"
      onClick={onClick}
      title={`Inspect ${node.label}`}
      className="group flex w-full items-center gap-2.5 rounded border border-line bg-paper px-3 py-2.5 text-left transition-colors hover:border-line-strong hover:bg-raised"
    >
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-line bg-canvas font-mono text-[9px] font-semibold tracking-[0.06em] text-ink-800"
        aria-hidden="true"
      >
        {meta.code}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px] font-medium text-ink-950">{node.label}</div>
        <div className="truncate font-mono text-[10px] text-ink-400">{node.externalId}</div>
      </div>
      <span className="shrink-0 rounded-sm border border-line bg-canvas px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.06em] text-ink-500">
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
          <span className="w-3 text-center font-mono text-[11px] text-accent-700" aria-hidden="true">
            ↓
          </span>
          <span className="rounded-sm border border-line-strong bg-mist px-2 py-0.5 font-mono text-[10px] font-medium tracking-[0.06em] text-ink-900">
            {edge.edgeType}
          </span>
          <span className="text-[11.5px] text-ink-400">{edgeTypeLabel(edge.edgeType)}</span>
        </div>
        <NodeMini node={target} externalId={edge.target} onClick={() => onSelectNode(edge.target)} />
      </div>

      <p className="text-[12.5px] leading-relaxed text-ink-500">{EDGE_MEANING[edge.edgeType]}</p>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded border border-line bg-line">
        <div className="min-w-0 bg-paper px-3.5 py-2.5">
          <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-400">Edge ID</div>
          <div className="mt-0.5 font-mono text-[12px] font-medium text-ink-900">#{edge.id}</div>
        </div>
        <div className="min-w-0 bg-paper px-3.5 py-2.5">
          <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-400">Type</div>
          <div className="mt-0.5 truncate font-mono text-[12px] font-medium text-ink-900">
            {edge.edgeType}
          </div>
        </div>
        <div className="col-span-2 min-w-0 bg-paper px-3.5 py-2.5">
          <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-400">
            Direction
          </div>
          <div className="mt-0.5 truncate font-mono text-[11px] text-ink-700">
            {edge.source} <span className="text-ink-400">→</span> {edge.target}
          </div>
        </div>
      </div>

      <div className="rounded border border-line bg-paper p-3.5">
        <div className="text-[12.5px] font-semibold tracking-[-0.01em] text-ink-950">Test removing this edge</div>
        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-500">
          {simulated
            ? 'Add this edge to the active what-if simulation. The analyzer re-runs immediately on the modified graph.'
            : 'The analyzer re-runs BFS, Tarjan SCC, DFS and the shadow-admin check on the graph without this edge. Nothing is saved.'}
        </p>
        <Button
          variant="danger"
          size="sm"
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
      title="Nothing selected"
      description={
        <>
          Click a node or an edge on the graph, or pick a finding, to inspect its details here. You can also{' '}
          {pluralize(findings.length, 'finding')} from the Findings tab.
        </>
      }
      className="border-0 bg-transparent py-12"
    />
  );
}
