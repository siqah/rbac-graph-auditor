import {
  NODE_TYPE_META,
  SEMANTIC_COLORS,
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
  /** Semantic accent for emphasized edges; defaults to the finding severity color. */
  accentColor?: string;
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
  const showSensitivity =
    node.sensitivity !== 'LOW' && node.nodeType !== 'USER' && node.nodeType !== 'GROUP';
  const content = (
    <>
      <span
        className="flex h-8 w-9 shrink-0 items-center justify-center rounded border border-line bg-paper font-mono text-[9px] font-semibold tracking-[0.08em]"
        style={{ color: meta.color }}
        aria-hidden="true"
      >
        {meta.code}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13px] font-medium tracking-[-0.005em] text-ink-950">
            {node.label}
          </span>
          {badge ? (
            <span className="shrink-0 rounded-sm border border-line bg-canvas px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.12em] text-ink-500">
              {badge}
            </span>
          ) : null}
        </div>
        <div className="truncate font-mono text-[10px] text-ink-400">{node.externalId}</div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <span className="hidden font-mono text-[9px] uppercase tracking-[0.1em] text-ink-400 sm:inline">
          {meta.label}
        </span>
        {showSensitivity ? <SensitivityBadge sensitivity={node.sensitivity} /> : null}
      </div>
    </>
  );

  const className = cn(
    'flex w-full items-center gap-3 rounded border border-line bg-paper text-left transition-colors duration-150',
    compact ? 'px-2.5 py-2' : 'px-3 py-2.5',
    onClick && 'hover:border-line-strong hover:bg-raised',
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
    <div className="flex items-center gap-2 py-1 pl-4">
      <span
        className={cn(
          'w-3 shrink-0 text-center font-mono text-[11px] leading-none',
          emphasized ? undefined : 'text-ink-400',
        )}
        style={emphasized ? { color } : undefined}
        aria-hidden="true"
      >
        ↓
      </span>
      <span
        className={cn(
          'inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 font-mono text-[10px] transition-colors duration-150',
          emphasized ? '' : 'border-line bg-canvas text-ink-400',
        )}
        style={
          emphasized
            ? { color, borderColor: `${color}55`, backgroundColor: `${color}0d` }
            : undefined
        }
      >
        {edge.edgeType}
        <span
          className={cn(
            'font-sans text-[10.5px] normal-case',
            emphasized ? 'opacity-75' : 'text-ink-400',
          )}
        >
          {edgeTypeLabel(edge.edgeType)}
        </span>
      </span>
      {closingTo ? (
        <span className="truncate text-[11px] text-ink-400">
          returns to <span className="font-medium text-ink-700">{closingTo}</span>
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
 *
 * With no `emphasizedEdges` the whole chain is rendered in ink. Drift views provide a set of
 * triggering edges, which are highlighted with the semantic accent.
 */
export function PathView({
  finding,
  emphasizedEdges,
  accentColor,
  onNodeClick,
  className,
}: PathViewProps) {
  const { findingType, path } = finding;
  const severityColor = SEVERITY_META[finding.severity]?.color ?? SEMANTIC_COLORS.critical;
  const highlightColor = emphasizedEdges ? accentColor ?? severityColor : SEMANTIC_COLORS.neutral;
  const nodeById = new Map(path.nodes.map((node) => [node.externalId, node]));
  const isEmphasized = (edge: PathEdge) =>
    emphasizedEdges
      ? emphasizedEdges.has(edgeTripleKey(edge.source, edge.target, edge.edgeType))
      : true;

  if (findingType === 'SHADOW_ADMIN') {
    const root = path.nodes[0];
    const targets = path.nodes.slice(1);
    return (
      <div className={cn('space-y-3', className)}>
        {root ? (
          <NodeRow
            node={root}
            badge="identity"
            compact
            onClick={onNodeClick ? () => onNodeClick(root.externalId) : undefined}
          />
        ) : null}
        <div className="pl-4 font-mono text-[10.5px] leading-relaxed text-ink-500">
          ↳ reaches {pluralize(targets.length, 'critical resource')} through the shortest-path tree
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
          <details className="group rounded border border-line bg-paper" open={path.edges.length <= 6}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium text-ink-700">
              <span className="inline-flex items-center gap-2">
                Shortest-path tree
                <span className="rounded-sm border border-line bg-canvas px-1.5 py-0.5 font-mono text-[10px] leading-none text-ink-500">
                  {path.edges.length}
                </span>
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-400 group-open:hidden">
                Show edges
              </span>
              <span className="hidden font-mono text-[10px] uppercase tracking-[0.08em] text-ink-400 group-open:inline">
                Hide edges
              </span>
            </summary>
            <div className="divide-y divide-line border-t border-line">
              {path.edges.map((edge) => {
                const source = nodeById.get(edge.source);
                const target = nodeById.get(edge.target);
                const emphasized = isEmphasized(edge);
                return (
                  <div
                    key={edgeTripleKey(edge.source, edge.target, edge.edgeType)}
                    className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-[11.5px] text-ink-500"
                  >
                    <span className="font-medium text-ink-800">{source?.label ?? edge.source}</span>
                    <span
                      className={cn(
                        'rounded-sm border px-1.5 py-0.5 font-mono text-[9.5px]',
                        emphasized ? undefined : 'border-line bg-canvas text-ink-400',
                      )}
                      style={
                        emphasized
                          ? {
                              color: highlightColor,
                              backgroundColor: `${highlightColor}0d`,
                              borderColor: `${highlightColor}55`,
                            }
                          : undefined
                      }
                    >
                      {edge.edgeType}
                    </span>
                    <span className="font-medium text-ink-800">{target?.label ?? edge.target}</span>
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
                  color={highlightColor}
                  closingTo={
                    closingEdge
                      ? nodeById.get(edges[index].target)?.label ?? edges[index].target
                      : undefined
                  }
                />
              ) : null}
            </div>
          );
        })}
        <div className="mt-2 flex items-start gap-2 rounded border border-dashed border-line-strong px-3 py-2.5 text-[11.5px] leading-relaxed text-ink-500">
          <span className="font-mono text-[11px] text-ink-400" aria-hidden="true">
            ↳
          </span>
          <span>
            Loop closes back to <span className="font-medium text-ink-800">{nodes[0]?.label ?? 'start'}</span> — naive
            evaluators can recurse forever.
          </span>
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
            <EdgeConnector
              edge={edges[index]}
              emphasized={isEmphasized(edges[index])}
              color={highlightColor}
            />
          ) : null}
        </div>
      ))}
    </div>
  );
}
