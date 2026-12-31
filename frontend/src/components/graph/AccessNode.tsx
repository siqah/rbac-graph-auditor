import type { CSSProperties } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { NODE_WIDTH } from '../../lib/graphLayout';
import { NODE_TYPE_META, SENSITIVITY_META } from '../../lib/presentation';
import type { GraphNode } from '../../lib/types';
import { cn } from '../../lib/utils';
import { NODE_TYPE_ICON } from './nodeIcons';

export type AccessNodeVariant = 'default' | 'highlight' | 'selected' | 'dimmed';

export type AccessNodeData = {
  node: GraphNode;
  variant: AccessNodeVariant;
  /** Semantic or type accent for the left rail and active border. */
  accent: string;
  /** Optional reachability summary used for the compact blast-radius pill. */
  blastRadius?: { reachableResources: number; criticalResources: number } | null;
};

export type AccessFlowNode = Node<AccessNodeData, 'access'>;

export function AccessNode({ data }: NodeProps<AccessFlowNode>) {
  const { node, variant, accent, blastRadius } = data;
  const meta = NODE_TYPE_META[node.nodeType];
  const sensitivityMeta = SENSITIVITY_META[node.sensitivity];
  const Icon = NODE_TYPE_ICON[node.nodeType];
  const dimmed = variant === 'dimmed';
  const selected = variant === 'selected';
  const highlighted = variant === 'highlight';
  const active = selected || highlighted;
  const criticalResource = node.nodeType === 'RESOURCE' && node.sensitivity === 'CRITICAL';
  const showCriticalPill =
    node.sensitivity === 'CRITICAL' && node.nodeType !== 'USER' && node.nodeType !== 'GROUP';
  const showBlastPill = !showCriticalPill && !!blastRadius && node.nodeType === 'USER';
  const railColor = active ? accent : meta.color;

  const style: CSSProperties = {
    width: NODE_WIDTH,
    borderColor: active
      ? accent
      : criticalResource
        ? 'rgba(239, 68, 68, 0.62)'
        : undefined,
    boxShadow: selected
      ? `0 0 0 1.5px ${accent}, 0 0 18px ${accent}33`
      : highlighted
        ? `0 0 0 1px ${accent}, 0 0 14px ${accent}26`
        : criticalResource
          ? 'inset 0 0 0 1px rgba(239, 68, 68, 0.14)'
          : undefined,
  };

  return (
    <div
      className={cn(
        'access-node relative flex h-full w-full items-center gap-2.5 overflow-hidden rounded-md border bg-paper pl-3 pr-2.5 transition-[opacity,border-color,background-color,box-shadow] duration-150',
        selected ? 'bg-raised' : highlighted ? 'bg-raised' : 'border-line',
        dimmed ? 'opacity-[0.15]' : 'opacity-100',
        !active && 'hover:border-line-strong hover:bg-raised',
      )}
      style={style}
      title={`${node.label} · ${node.externalId} · ${meta.label}${
        node.sensitivity !== 'LOW' ? ` · ${sensitivityMeta.label} sensitivity` : ''
      }`}
      data-node-type={node.nodeType}
      data-node-id={node.externalId}
      data-variant={variant}
    >
      <span
        className="absolute inset-y-0 left-0 w-[3px]"
        style={{ backgroundColor: railColor, opacity: active ? 1 : 0.9 }}
        aria-hidden="true"
      />
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-raised"
        style={{ color: active ? accent : meta.color }}
        aria-hidden="true"
      >
        <Icon className="h-4 w-4" strokeWidth={1.8} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[12px] font-semibold leading-tight tracking-[-0.01em] text-ink-950">
            {node.label}
          </span>
        </div>
        <div className="mt-1 flex items-center gap-1.5">
          <span
            className="shrink-0 font-mono text-[8px] font-semibold uppercase tracking-[0.08em]"
            style={{ color: meta.color }}
            aria-hidden="true"
          >
            {meta.code}
          </span>
          <span className="truncate font-mono text-[9px] leading-none text-ink-500">
            {node.externalId}
          </span>
        </div>
      </div>
      {showCriticalPill ? (
        <span
          className="shrink-0 rounded border border-critical/50 bg-critical/10 px-1.5 py-1 font-mono text-[7.5px] font-bold uppercase leading-none tracking-[0.08em] text-critical"
          title={`${sensitivityMeta.label} sensitivity`}
        >
          CRIT
        </span>
      ) : showBlastPill && blastRadius ? (
        <span
          className={cn(
            'shrink-0 rounded border px-1.5 py-1 font-mono text-[8px] font-semibold leading-none',
            blastRadius.criticalResources > 0
              ? 'border-critical/40 bg-critical/10 text-critical'
              : 'border-line-strong bg-raised text-ink-600',
          )}
          title={`Blast radius: ${blastRadius.reachableResources} reachable resources, ${blastRadius.criticalResources} critical`}
        >
          {blastRadius.reachableResources}
        </span>
      ) : null}

      {/* Hidden routing anchors: forward edges leave right and enter left, backward edges use
          the facing sides across the column gap, and same-column edges arc from right to right. */}
      <Handle type="target" position={Position.Left} id="in-left" isConnectable={false} />
      <Handle type="target" position={Position.Right} id="in-right" isConnectable={false} />
      <Handle type="source" position={Position.Right} id="out-right" isConnectable={false} />
      <Handle type="source" position={Position.Left} id="out-left" isConnectable={false} />
    </div>
  );
}
