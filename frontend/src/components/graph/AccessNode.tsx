import type { CSSProperties } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { NODE_WIDTH } from '../../lib/graphLayout';
import { NODE_TYPE_META, SENSITIVITY_META } from '../../lib/presentation';
import type { GraphNode } from '../../lib/types';
import { cn } from '../../lib/utils';

export type AccessNodeVariant = 'default' | 'highlight' | 'selected' | 'dimmed';

export type AccessNodeData = {
  node: GraphNode;
  variant: AccessNodeVariant;
  /** Ink or accent used for the left rail and active border. */
  accent: string;
};

export type AccessFlowNode = Node<AccessNodeData, 'access'>;

export function AccessNode({ data }: NodeProps<AccessFlowNode>) {
  const { node, variant, accent } = data;
  const meta = NODE_TYPE_META[node.nodeType];
  const sensitivityMeta = SENSITIVITY_META[node.sensitivity];
  const showSensitivity =
    node.sensitivity !== 'LOW' && node.nodeType !== 'USER' && node.nodeType !== 'GROUP';
  const dimmed = variant === 'dimmed';
  const selected = variant === 'selected';
  const highlighted = variant === 'highlight';
  const active = selected || highlighted;

  // Ink ramp is monotonic by node type; only active states (selection / audit proof) use accent.
  const railColor = active ? accent : meta.color;

  const style: CSSProperties = {
    width: NODE_WIDTH,
    borderColor: selected ? accent : highlighted ? accent : undefined,
    // Solid 1px ring (no blur): also serves as the DOM signal for active and highlighted nodes.
    boxShadow: selected
      ? `0 0 0 1.5px ${accent}`
      : highlighted
        ? `0 0 0 1px ${accent}`
        : undefined,
  };

  return (
    <div
      className={cn(
        'relative flex h-full w-full items-center gap-2.5 rounded border bg-paper px-2.5 transition-[opacity,border-color,background-color] duration-150',
        selected ? 'bg-raised' : highlighted ? 'bg-raised' : 'border-line',
        dimmed ? 'opacity-25' : 'opacity-100',
        !active && 'hover:border-line-strong',
      )}
      style={style}
      title={`${node.label} · ${node.externalId} · ${meta.label}${
        showSensitivity ? ` · ${sensitivityMeta.label} sensitivity` : ''
      }`}
      data-node-type={node.nodeType}
    >
      <span
        className="absolute inset-y-0 left-0 w-[3px]"
        style={{ backgroundColor: active ? railColor : `${railColor}`, opacity: active ? 1 : 0.75 }}
        aria-hidden="true"
      />
      <span
        className="ml-1 flex h-7 w-8 shrink-0 items-center justify-center rounded-sm border border-line bg-canvas font-mono text-[9px] font-semibold tracking-[0.06em]"
        style={{ color: active ? '#17150F' : meta.color }}
        aria-hidden="true"
      >
        {meta.code}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12px] font-medium leading-tight tracking-[-0.005em] text-ink-950">
          {node.label}
        </div>
        <div className="mt-1 truncate font-mono text-[9px] leading-none text-ink-400">{node.externalId}</div>
      </div>
      {showSensitivity ? (
        <span
          className="flex shrink-0 flex-col items-center gap-1 pr-0.5"
          title={`${sensitivityMeta.label} sensitivity`}
        >
          <span
            className="h-1.5 w-1.5 rounded-[1px]"
            style={{ backgroundColor: sensitivityMeta.color }}
            aria-hidden="true"
          />
          <span
            className="font-mono text-[8px] font-semibold uppercase leading-none tracking-[0.08em]"
            style={{ color: sensitivityMeta.color }}
            aria-hidden="true"
          >
            {node.sensitivity.slice(0, 1)}
          </span>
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
