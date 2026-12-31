import { BaseEdge, getBezierPath, type Edge, type EdgeProps } from '@xyflow/react';
import type { EdgeType } from '../../lib/types';
import { cn } from '../../lib/utils';

export type AccessEdgeGlow = 'critical' | 'high' | 'neutral' | null;

export type AccessEdgeData = {
  edgeId: number;
  edgeType: EdgeType;
  /** Text shown in the tag along the edge (usually the raw edge type). */
  label: string;
  /** Stroke colour when highlighted, or the default colour otherwise. */
  color: string;
  highlighted: boolean;
  dimmed: boolean;
  glowTone: AccessEdgeGlow;
  /** Zero-based index among parallel edges sharing the same source → target pair. */
  parallelIndex: number;
  parallelCount: number;
  route: AccessEdgeRoute;
};

/** How the edge travels between semantic columns: forward (left → right), backward, or inside one column. */
export type AccessEdgeRoute = 'forward' | 'backward' | 'same-column';

export type AccessFlowEdge = Edge<AccessEdgeData, 'access'>;

interface Geometry {
  path: string;
  labelX: number;
  labelY: number;
}

/**
 * Computes the SVG path for an edge. Regular edges use React Flow's cubic bezier; parallel edges
 * fan out with a vertical control-point offset so they remain individually clickable, and
 * self-loops arc over the top of their node.
 */
function buildGeometry(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number,
  sourcePosition: EdgeProps['sourcePosition'],
  targetPosition: EdgeProps['targetPosition'],
  route: AccessEdgeRoute,
  isSelfLoop: boolean,
  parallelIndex: number,
  parallelCount: number,
): Geometry {
  if (isSelfLoop) {
    const spread = parallelCount > 1 ? parallelIndex - (parallelCount - 1) / 2 : 0;
    const out = 62 + Math.abs(spread) * 32;
    const topY = sourceY - 66 - (spread + (parallelCount > 1 ? (parallelCount - 1) / 2 : 0)) * 30;
    const c1x = sourceX + out;
    const c2x = targetX - out;
    return {
      path: `M ${sourceX},${sourceY} C ${c1x},${topY} ${c2x},${topY} ${targetX},${targetY}`,
      labelX: (sourceX + targetX) / 2,
      labelY: (sourceY + targetY) / 4 + (topY * 3) / 4,
    };
  }

  if (route === 'same-column') {
    const spread = parallelCount > 1 ? Math.abs(parallelIndex - (parallelCount - 1) / 2) : 0;
    const directionKick = sourceY > targetY ? 24 : 0;
    const out = 56 + directionKick + parallelIndex * 24 + spread * 10;
    const sideX = Math.max(sourceX, targetX) + out;
    return {
      path: `M ${sourceX},${sourceY} C ${sideX},${sourceY} ${sideX},${targetY} ${targetX},${targetY}`,
      labelX: (sourceX + 6 * sideX + targetX) / 8,
      labelY: (sourceY + targetY) / 2,
    };
  }

  const offset = parallelCount > 1 ? (parallelIndex - (parallelCount - 1) / 2) * 34 : 0;

  if (offset === 0) {
    const [path, labelX, labelY] = getBezierPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
    });
    return { path, labelX, labelY };
  }

  const dx = Math.max(48, Math.abs(targetX - sourceX) * 0.45);
  const c1x = sourceX + dx;
  const c2x = targetX - dx;
  const c1y = sourceY + offset;
  const c2y = targetY + offset;
  return {
    path: `M ${sourceX},${sourceY} C ${c1x},${c1y} ${c2x},${c2y} ${targetX},${targetY}`,
    labelX: (sourceX + 3 * c1x + 3 * c2x + targetX) / 8,
    labelY: (sourceY + 3 * c1y + 3 * c2y + targetY) / 8,
  };
}

export function AccessEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
  style,
}: EdgeProps<AccessFlowEdge>) {
  if (!data) return null;

  const { label, color, highlighted, dimmed, glowTone, parallelIndex, parallelCount, route } = data;
  const { path, labelX, labelY } = buildGeometry(
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    route ?? 'forward',
    source === target,
    parallelIndex,
    parallelCount,
  );

  const tagWidth = Math.max(48, label.length * 5.8 + 16);
  const tagFill = highlighted ? color : '#161B26';
  const tagStroke = highlighted ? color : dimmed ? '#222938' : '#2F3A4D';
  const tagText = highlighted ? '#090B0F' : '#CBD5E1';

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        interactionWidth={22}
        className={cn(
          'access-edge-base',
          highlighted && 'access-edge--animated',
          highlighted && glowTone === 'critical' && 'access-edge--glow',
          highlighted && glowTone === 'high' && 'access-edge--glow access-edge--severity-high',
          highlighted && glowTone === 'neutral' && 'access-edge--glow access-edge--neutral',
        )}
        style={{
          ...style,
          stroke: color,
          strokeWidth: highlighted ? 2.3 : dimmed ? 1 : 1.25,
          strokeLinecap: 'round',
        }}
      />
      <g
        className="access-edge-tag"
        transform={`translate(${labelX}, ${labelY})`}
        pointerEvents="none"
        aria-hidden="true"
      >
        <rect
          x={-tagWidth / 2}
          y={-8}
          width={tagWidth}
          height={16}
          rx={3}
          fill={tagFill}
          stroke={tagStroke}
          strokeWidth={1}
        />
        <text
          x={0}
          y={0.5}
          textAnchor="middle"
          dominantBaseline="central"
          fill={tagText}
          fontSize={7.8}
          fontWeight={600}
          letterSpacing="0.06em"
          style={{ fontFamily: "'JetBrains Mono Variable', ui-monospace, SFMono-Regular, Menlo, monospace" }}
        >
          {label}
        </text>
      </g>
    </>
  );
}
