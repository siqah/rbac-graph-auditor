import type { EdgeType, Finding, FindingType, NodeType, Sensitivity, Severity } from './types';

/**
 * Domain encoding stays inside the ledger palette: node types are separated by a
 * monotonic ink ramp plus a 3-letter monospace code (never by decorative icon),
 * and findings are ranked by ink weight + explicit labels.
 */
export const NODE_TYPE_META: Record<
  NodeType,
  { label: string; plural: string; code: string; color: string; soft: string }
> = {
  USER: { label: 'Identity', plural: 'Identities', code: 'USR', color: '#17150F', soft: 'rgba(23,21,15,0.07)' },
  GROUP: { label: 'Group', plural: 'Groups', code: 'GRP', color: '#3A362C', soft: 'rgba(58,54,44,0.07)' },
  ROLE: { label: 'Role', plural: 'Roles', code: 'ROL', color: '#5C5648', soft: 'rgba(92,86,72,0.08)' },
  POLICY: { label: 'Policy', plural: 'Policies', code: 'POL', color: '#837C6C', soft: 'rgba(131,124,108,0.09)' },
  RESOURCE: { label: 'Resource', plural: 'Resources', code: 'RES', color: '#26231C', soft: 'rgba(38,35,28,0.07)' },
};

export const NODE_TYPE_ORDER: NodeType[] = ['USER', 'GROUP', 'ROLE', 'POLICY', 'RESOURCE'];

export const SENSITIVITY_META: Record<
  Sensitivity,
  { label: string; short: string; color: string; badgeClass: string; dotClass: string }
> = {
  CRITICAL: {
    label: 'Critical',
    short: 'C',
    color: '#17150F',
    badgeClass: 'border-ink-950 bg-ink-950 text-paper',
    dotClass: 'bg-ink-950',
  },
  HIGH: {
    label: 'High',
    short: 'H',
    color: '#5C5648',
    badgeClass: 'border-ink-500 text-ink-900',
    dotClass: 'bg-ink-600',
  },
  MEDIUM: {
    label: 'Medium',
    short: 'M',
    color: '#969082',
    badgeClass: 'border-line-strong text-ink-500',
    dotClass: 'bg-ink-400',
  },
  LOW: {
    label: 'Low',
    short: 'L',
    color: '#B8B2A4',
    badgeClass: 'border-line text-ink-400',
    dotClass: 'bg-ink-300',
  },
};

export const SEVERITY_META: Record<
  Severity,
  { label: string; color: string; soft: string; badgeClass: string; textClass: string }
> = {
  CRITICAL: {
    label: 'Critical',
    color: '#17150F',
    soft: 'rgba(23,21,15,0.06)',
    badgeClass: 'border-ink-950 bg-ink-950 text-paper',
    textClass: 'text-ink-950',
  },
  HIGH: {
    label: 'High',
    color: '#5C5648',
    soft: 'rgba(92,86,72,0.08)',
    badgeClass: 'border-ink-500 text-ink-900',
    textClass: 'text-ink-900',
  },
  MEDIUM: {
    label: 'Medium',
    color: '#969082',
    soft: 'rgba(150,144,130,0.12)',
    badgeClass: 'border-line-strong text-ink-500',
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
    badgeClass: 'border-line-strong text-ink-700',
  },
  CYCLE: {
    label: 'Circular inheritance',
    shortLabel: 'Cycle',
    code: 'CYC',
    badgeClass: 'border-line-strong text-ink-700',
  },
  SHADOW_ADMIN: {
    label: 'Shadow admin',
    shortLabel: 'Shadow admin',
    code: 'SHD',
    badgeClass: 'border-line-strong text-ink-700',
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

/** Ink tone for graph nodes. Sensitive resources darken to signal audited sinks. */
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
