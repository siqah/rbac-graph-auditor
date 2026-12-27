import { ArrowDown, CornerDownLeft, GitBranch, Network } from 'lucide-react';
import {
  NODE_TYPE_META,
  SEVERITY_META,
  edgeTripleKey,
  edgeTypeLabel,
} from '../lib/presentation';
import type { Finding, PathEdge, PathNode } from '../lib/types';
import { cn, pluralize } from '../lib/utils';
import { SensitivityBadge } from './ui';

type FindingShape = Pick<Finding, 'findingType' | 'severity' | 'path'>;

interface PathViewProps {
  finding: FindingShape;
  /** When provided, only edges whose triple is in this set are visually emphasized. */
  emphasizedEdges?: Set<string>;
  onNodeClick?: (externalId: string) => void;
  className?: string;
}

function NodeRow({
  node,
  badge,
  compact,
  onClick,
}: {
  node: PathNode;
  badge?: string;
  compact?: boolean;
  onClick?: () => void;
}) {
  const meta = NODE_TYPE_META[node.nodeType];
  const Icon = meta.icon;
  const showSensitivity =
    node.sensitivity !== 'LOW' && node.nodeType !== 'USER' && node.nodeType !== 'GROUP';
  const content = (
    <>
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.05]"
        style={{ backgroundColor: meta.soft, color: meta.color }}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13px] font-medium text-slate-100">{node.label}</span>
          {badge ? (
            <span className="shrink-0 rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-slate-300">
              {badge}
            </span>
          ) : null}
        </div>
        <div className="truncate font-mono text-[10.5px] text-slate-500">{node.externalId}</div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <span className="hidden rounded-md border border-white/[0.06] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-slate-400 sm:inline">
          {meta.label}
        </span>
        {showSensitivity ? <SensitivityBadge sensitivity={node.sensitivity} /> : null}
      </div>
    </>
  );

  const className = cn(
    'flex w-full items-center gap-3 rounded-xl border border-white/[0.06] bg-ink-900/70 text-left transition',
    compact ? 'px-2.5 py-2' : 'px-3 py-2.5',
    onClick && 'hover:border-accent-400/30 hover:bg-ink-800/80',
  );

  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick}>
        {content}
      </button>
    );
  }
  return <div className={className}>{content}</div>;
}

function EdgeConnector({
  edge,
  emphasized,
  color,
  closingTo,
}: {
  edge: PathEdge;
  emphasized: boolean;
  color: string;
  closingTo?: string;
}) {
  return (
    <div className="flex items-center gap-2 py-1 pl-3.5">
      <span className="flex h-7 w-4 items-center justify-center">
        <ArrowDown
          className="h-3.5 w-3.5"
          style={{ color: emphasized ? color : '#475569' }}
          aria-hidden="true"
        />
      </span>
      <span
        className={cn(
          'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[10px] transition',
          emphasized ? 'border-transparent' : 'border-white/[0.06] bg-white/[0.025] text-slate-500',
        )}
        style={
          emphasized
            ? { color, backgroundColor: `${color}14`, borderColor: `${color}40` }
            : undefined
        }
      >
        {edge.edgeType}
        <span
          className={cn(
            'font-sans text-[10.5px] normal-case',
            emphasized ? 'opacity-70' : 'text-slate-500',
          )}
        >
          {edgeTypeLabel(edge.edgeType)}
        </span>
      </span>
      {closingTo ? (
        <span className="truncate text-[11px] text-slate-500">
          returns to <span className="text-slate-300">{closingTo}</span>
        </span>
      ) : null}
    </div>
  );
}

/**
 * Renders the proof behind a finding:
 *  - escalation paths as a linear chain of nodes and typed edges,
 *  - cycles as the loop reconstructed from the strongly connected component,
 *  - shadow admins as the reached critical resources plus their shortest-path tree.
 */
export function PathView({ finding, emphasizedEdges, onNodeClick, className }: PathViewProps) {
  const { findingType, severity, path } = finding;
  const color = SEVERITY_META[severity].color;
  const nodeById = new Map(path.nodes.map((node) => [node.externalId, node]));
  const isEmphasized = (edge: PathEdge) =>
    emphasizedEdges ? emphasizedEdges.has(edgeTripleKey(edge.source, edge.target, edge.edgeType)) : true;

  if (findingType === 'SHADOW_ADMIN') {
    const root = path.nodes[0];
    const targets = path.nodes.slice(1);
    return (
      <div className={cn('space-y-3', className)}>
        {root ? <NodeRow node={root} badge="identity" compact onClick={onNodeClick ? () => onNodeClick(root.externalId) : undefined} /> : null}
        <div className="flex items-center gap-2 pl-3.5 text-[11px] text-slate-500">
          <Network className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
          reaches {pluralize(targets.length, 'critical resource')} through the shortest-path tree
        </div>
        {targets.length > 0 ? (
          <div className="space-y-1.5">
            {targets.map((target) => (
              <NodeRow
                key={target.externalId}
                node={target}
                compact
                onClick={onNodeClick ? () => onNodeClick(target.externalId) : undefined}
              />
            ))}
          </div>
        ) : null}
        {path.edges.length > 0 ? (
          <details className="group rounded-xl border border-white/[0.06] bg-ink-900/50" open={path.edges.length <= 6}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium text-slate-300">
              <span className="inline-flex items-center gap-2">
                <GitBranch className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                Shortest-path tree
                <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                  {path.edges.length}
                </span>
              </span>
              <span className="text-[11px] text-slate-500 group-open:hidden">Show edges</span>
              <span className="hidden text-[11px] text-slate-500 group-open:inline">Hide edges</span>
            </summary>
            <div className="space-y-1 border-t border-white/[0.05] p-2">
              {path.edges.map((edge) => {
                const source = nodeById.get(edge.source);
                const target = nodeById.get(edge.target);
                const emphasized = isEmphasized(edge);
                return (
                  <div
                    key={edgeTripleKey(edge.source, edge.target, edge.edgeType)}
                    className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg px-2 py-1.5 text-[11.5px] text-slate-400"
                  >
                    <span className="font-medium text-slate-200">{source?.label ?? edge.source}</span>
                    <span
                      className="rounded border px-1.5 py-0.5 font-mono text-[9.5px]"
                      style={
                        emphasized
                          ? { color, backgroundColor: `${color}14`, borderColor: `${color}40` }
                          : { borderColor: 'rgba(255,255,255,0.07)', color: '#94a3b8' }
                      }
                    >
                      {edge.edgeType}
                    </span>
                    <span className="font-medium text-slate-200">{target?.label ?? edge.target}</span>
                  </div>
                );
              })}
            </div>
          </details>
        ) : null}
      </div>
    );
  }

  const edges: PathEdge[] = path.edges;
  const nodes: PathNode[] = path.nodes;

  if (findingType === 'CYCLE') {
    return (
      <div className={cn('space-y-0', className)}>
        {nodes.map((node, index) => {
          const closingEdge = index === nodes.length - 1 ? edges[nodes.length - 1] : undefined;
          return (
            <div key={`${node.externalId}-${index}`}>
              <NodeRow
                node={node}
                compact
                badge={index === 0 ? 'cycle start' : undefined}
                onClick={onNodeClick ? () => onNodeClick(node.externalId) : undefined}
              />
              {index < edges.length ? (
                <EdgeConnector
                  edge={edges[index]}
                  emphasized={isEmphasized(edges[index])}
                  color={color}
                  closingTo={closingEdge ? (nodeById.get(edges[index].target)?.label ?? edges[index].target) : undefined}
                />
              ) : null}
            </div>
          );
        })}
        <div className="flex items-center gap-2 rounded-xl border border-dashed border-white/[0.08] px-3 py-2 text-[11.5px] text-slate-500">
          <CornerDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Loop closes back to <span className="font-medium text-slate-300">{nodes[0]?.label ?? 'start'}</span> — naive evaluators can recurse forever.
        </div>
      </div>
    );
  }

  // ESCALATION_PATH (and any other linear proof)
  return (
    <div className={cn('space-y-0', className)}>
      {nodes.map((node, index) => (
        <div key={`${node.externalId}-${index}`}>
          <NodeRow
            node={node}
            compact
            badge={index === 0 ? 'start' : index === nodes.length - 1 ? 'target' : undefined}
            onClick={onNodeClick ? () => onNodeClick(node.externalId) : undefined}
          />
          {index < edges.length ? (
            <EdgeConnector edge={edges[index]} emphasized={isEmphasized(edges[index])} color={color} />
          ) : null}
        </div>
      ))}
    </div>
  );
}
