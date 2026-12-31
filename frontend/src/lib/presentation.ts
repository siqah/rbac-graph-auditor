import type { EdgeType, Finding, FindingType, NodeType, Sensitivity, Severity } from './types';

/**
 * Domain encoding for the precision workbench: node types are separated by muted identity hues
 * plus a compact icon/code, while severity uses the three strict semantic status colors.
 */
export const SEMANTIC_COLORS = {
  critical: '#EF4444',
  high: '#F59E0B',
  safe: '#10B981',
  neutral: '#94A3B8',
} as const;

export const NODE_TYPE_META: Record<
  NodeType,
  { label: string; plural: string; code: string; color: string; soft: string }
> = {
  USER: { label: 'Identity', plural: 'Identities', code: 'USR', color: '#7AA2D6', soft: 'rgba(122,162,214,0.14)' },
  GROUP: { label: 'Group', plural: 'Groups', code: 'GRP', color: '#9B8FD6', soft: 'rgba(155,143,214,0.14)' },
  ROLE: { label: 'Role', plural: 'Roles', code: 'ROL', color: '#2EB8D0', soft: 'rgba(46,184,208,0.14)' },
  POLICY: { label: 'Policy', plural: 'Policies', code: 'POL', color: '#7C8DA6', soft: 'rgba(124,141,166,0.14)' },
  RESOURCE: { label: 'Resource', plural: 'Resources', code: 'RES', color: '#8FA3BA', soft: 'rgba(143,163,186,0.14)' },
};

export const NODE_TYPE_ORDER: NodeType[] = ['USER', 'GROUP', 'ROLE', 'POLICY', 'RESOURCE'];

export const SENSITIVITY_META: Record<
  Sensitivity,
  { label: string; short: string; color: string; badgeClass: string; dotClass: string }
> = {
  CRITICAL: {
    label: 'Critical',
    short: 'C',
    color: SEMANTIC_COLORS.critical,
    badgeClass: 'border-critical/40 bg-critical/10 text-critical',
    dotClass: 'bg-critical',
  },
  HIGH: {
    label: 'High',
    short: 'H',
    color: SEMANTIC_COLORS.high,
    badgeClass: 'border-high/40 bg-high/10 text-high',
    dotClass: 'bg-high',
  },
  MEDIUM: {
    label: 'Medium',
    short: 'M',
    color: SEMANTIC_COLORS.neutral,
    badgeClass: 'border-line-strong bg-mist/50 text-ink-600',
    dotClass: 'bg-ink-500',
  },
  LOW: {
    label: 'Low',
    short: 'L',
    color: '#64748B',
    badgeClass: 'border-line text-ink-500',
    dotClass: 'bg-ink-600',
  },
};

export const SEVERITY_META: Record<
  Severity,
  { label: string; color: string; soft: string; badgeClass: string; textClass: string }
> = {
  CRITICAL: {
    label: 'Critical',
    color: SEMANTIC_COLORS.critical,
    soft: 'rgba(239,68,68,0.12)',
    badgeClass: 'border-critical/40 bg-critical/15 text-critical',
    textClass: 'text-critical',
  },
  HIGH: {
    label: 'High',
    color: SEMANTIC_COLORS.high,
    soft: 'rgba(245,158,11,0.12)',
    badgeClass: 'border-high/40 bg-high/15 text-high',
    textClass: 'text-high',
  },
  MEDIUM: {
    label: 'Medium',
    color: SEMANTIC_COLORS.neutral,
    soft: 'rgba(148,163,184,0.12)',
    badgeClass: 'border-line-strong bg-mist/70 text-ink-600',
    textClass: 'text-ink-500',
  },
};

export const FINDING_TYPE_META: Record<
  FindingType,
  { label: string; shortLabel: string; code: string; badgeClass: string }
> = {
  ESCALATION_PATH: {
    label: 'Escalation path',
    shortLabel: 'Path',
    code: 'ESC',
    badgeClass: 'border-line-strong bg-raised text-ink-600',
  },
  CYCLE: {
    label: 'Circular inheritance',
    shortLabel: 'Cycle',
    code: 'CYC',
    badgeClass: 'border-line-strong bg-raised text-ink-600',
  },
  SHADOW_ADMIN: {
    label: 'Shadow admin',
    shortLabel: 'Shadow admin',
    code: 'SHD',
    badgeClass: 'border-line-strong bg-raised text-ink-600',
  },
};

export const EDGE_TYPE_LABEL: Record<EdgeType, string> = {
  MEMBER_OF: 'member of',
  ASSUMES: 'assumes',
  GRANTS: 'grants',
  CAN_READ: 'can read',
  CAN_WRITE: 'can write',
  CAN_DELETE: 'can delete',
  CAN_ADMIN: 'can admin',
};

export function edgeTypeLabel(type: EdgeType): string {
  return EDGE_TYPE_LABEL[type] ?? type;
}

/** Stable identity for an edge triple, matching how the backend de-duplicates edges. */
export function edgeTripleKey(source: string, target: string, edgeType: EdgeType): string {
  return `${source}\u0000${target}\u0000${edgeType}`;
}

/** Accent rail for graph nodes. Sensitive resources take their semantic sink color. */
export function nodeAccent(node: { nodeType: NodeType; sensitivity: Sensitivity }): string {
  if (node.nodeType === 'RESOURCE' && (node.sensitivity === 'CRITICAL' || node.sensitivity === 'HIGH')) {
    return SENSITIVITY_META[node.sensitivity].color;
  }
  return NODE_TYPE_META[node.nodeType].color;
}

export function findingTone(finding: Pick<Finding, 'severity'>): string {
  return SEVERITY_META[finding.severity].color;
}

export function countNodeTypes(nodes: Array<{ nodeType: NodeType }>): Record<NodeType, number> {
  const counts: Record<NodeType, number> = { USER: 0, GROUP: 0, ROLE: 0, POLICY: 0, RESOURCE: 0 };
  for (const node of nodes) counts[node.nodeType]++;
  return counts;
}

export const SEVERITY_ORDER: Severity[] = ['CRITICAL', 'HIGH', 'MEDIUM'];
export const FINDING_TYPE_ORDER: FindingType[] = ['ESCALATION_PATH', 'CYCLE', 'SHADOW_ADMIN'];
