import type { CSSProperties } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { NODE_WIDTH } from '../../lib/graphLayout';
import { NODE_TYPE_META, SENSITIVITY_META, nodeAccent } from '../../lib/presentation';
import type { GraphNode } from '../../lib/types';
import { cn } from '../../lib/utils';

export type AccessNodeVariant = 'default' | 'highlight' | 'selected' | 'dimmed';

export type AccessNodeData = {
  node: GraphNode;
  variant: AccessNodeVariant;
  /** Accent used for the icon, left rail and (when active) border/glow. */
  accent: string;
};

export type AccessFlowNode = Node<AccessNodeData, 'access'>;

export function AccessNode({ data }: NodeProps<AccessFlowNode>) {
  const { node, variant, accent } = data;
  const meta = NODE_TYPE_META[node.nodeType];
  const Icon = meta.icon;
  const sensitivityMeta = SENSITIVITY_META[node.sensitivity];
  const showSensitivity =
    node.sensitivity !== 'LOW' && node.nodeType !== 'USER' && node.nodeType !== 'GROUP';
  const dimmed = variant === 'dimmed';
  const selected = variant === 'selected';
  const highlighted = variant === 'highlight';
  const active = selected || highlighted;
  const accentColor = active ? accent : nodeAccent(node);

  const style: CSSProperties = {
    width: NODE_WIDTH,
    borderColor: selected ? accent : highlighted ? `${accent}b3` : undefined,
    boxShadow: selected
      ? `0 0 0 2px ${accent}59, 0 0 26px -4px ${accent}aa, 0 18px 34px -22px rgba(0,0,0,0.95)`
      : highlighted
        ? `0 0 0 1px ${accent}4d, 0 0 22px -7px ${accent}99, 0 14px 30px -22px rgba(0,0,0,0.95)`
        : undefined,
  };

  return (
    <div
      className={cn(
        'relative flex h-full w-full items-center gap-2.5 rounded-[14px] border bg-ink-850/95 px-2.5 transition-[opacity,border-color,box-shadow,background-color] duration-200',
        dimmed ? 'opacity-25 saturate-[0.45]' : 'opacity-100',
        active ? 'bg-ink-800' : 'border-white/[0.08] hover:border-white/[0.2] hover:bg-ink-800/90',
      )}
      style={style}
      title={`${node.label} · ${node.externalId} · ${meta.label}${
        showSensitivity ? ` · ${sensitivityMeta.label} sensitivity` : ''
      }`}
      data-node-type={node.nodeType}
    >
      <span
        className="absolute inset-y-2 left-0 w-[3px] rounded-r-full"
        style={{ backgroundColor: accentColor, opacity: active ? 1 : 0.7 }}
        aria-hidden="true"
      />
      <span
        className="ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-white/[0.05]"
        style={{ backgroundColor: `${accentColor}1c`, color: accentColor }}
        aria-hidden="true"
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12px] font-medium leading-tight text-slate-100">{node.label}</div>
        <div className="mt-1 truncate font-mono text-[9.5px] leading-none text-slate-500">{node.externalId}</div>
      </div>
      {showSensitivity ? (
        <span
          className="flex shrink-0 flex-col items-center gap-1 pr-0.5"
          title={`${sensitivityMeta.label} sensitivity`}
        >
          <span
            className="h-2 w-2 rounded-full"
            style={{
              backgroundColor: sensitivityMeta.color,
              boxShadow: active ? `0 0 8px ${sensitivityMeta.color}` : undefined,
            }}
            aria-hidden="true"
          />
          <span
            className="font-mono text-[8px] font-semibold uppercase leading-none tracking-wider"
            style={{ color: sensitivityMeta.color }}
            aria-hidden="true"
          >
            {node.sensitivity.slice(0, 1)}
          </span>
        </span>
      ) : null}

      {/* Hidden routing anchors: forward edges leave right → enter left, backward edges use the
          facing sides across the column gap, and same-column edges arc from right to right. */}
      <Handle type="target" position={Position.Left} id="in-left" isConnectable={false} />
      <Handle type="target" position={Position.Right} id="in-right" isConnectable={false} />
      <Handle type="source" position={Position.Right} id="out-right" isConnectable={false} />
      <Handle type="source" position={Position.Left} id="out-left" isConnectable={false} />
    </div>
  );
}
