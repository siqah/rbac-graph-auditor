import type { LucideIcon } from 'lucide-react';
import {
  CircleAlert,
  Crown,
  Database,
  GitBranch,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  UserRound,
  UsersRound,
} from 'lucide-react';
import type { EdgeType, Finding, FindingType, NodeType, Sensitivity, Severity } from './types';

export const NODE_TYPE_META: Record<NodeType, { label: string; plural: string; color: string; soft: string; icon: LucideIcon }> = {
  USER: { label: 'Identity', plural: 'Identities', color: '#38bdf8', soft: 'rgba(56,189,248,0.12)', icon: UserRound },
  GROUP: { label: 'Group', plural: 'Groups', color: '#a78bfa', soft: 'rgba(167,139,250,0.12)', icon: UsersRound },
  ROLE: { label: 'Role', plural: 'Roles', color: '#fbbf24', soft: 'rgba(251,191,36,0.12)', icon: ShieldCheck },
  POLICY: { label: 'Policy', plural: 'Policies', color: '#2dd4bf', soft: 'rgba(45,212,191,0.12)', icon: ScrollText },
  RESOURCE: { label: 'Resource', plural: 'Resources', color: '#94a3b8', soft: 'rgba(148,163,184,0.12)', icon: Database },
};

export const NODE_TYPE_ORDER: NodeType[] = ['USER', 'GROUP', 'ROLE', 'POLICY', 'RESOURCE'];

export const SENSITIVITY_META: Record<Sensitivity, { label: string; color: string; badgeClass: string; dotClass: string }> = {
  CRITICAL: {
    label: 'Critical',
    color: '#fb7185',
    badgeClass: 'border-rose-400/30 bg-rose-500/10 text-rose-300',
    dotClass: 'bg-rose-400',
  },
  HIGH: {
    label: 'High',
    color: '#fb923c',
    badgeClass: 'border-orange-400/30 bg-orange-500/10 text-orange-300',
    dotClass: 'bg-orange-400',
  },
  MEDIUM: {
    label: 'Medium',
    color: '#facc15',
    badgeClass: 'border-amber-400/30 bg-amber-500/10 text-amber-200',
    dotClass: 'bg-amber-400',
  },
  LOW: {
    label: 'Low',
    color: '#94a3b8',
    badgeClass: 'border-slate-500/30 bg-slate-500/10 text-slate-300',
    dotClass: 'bg-slate-400',
  },
};

export const SEVERITY_META: Record<Severity, { label: string; color: string; soft: string; badgeClass: string; textClass: string }> = {
  CRITICAL: {
    label: 'Critical',
    color: '#fb7185',
    soft: 'rgba(251,113,133,0.14)',
    badgeClass: 'border-rose-400/30 bg-rose-500/10 text-rose-300',
    textClass: 'text-rose-300',
  },
  HIGH: {
    label: 'High',
    color: '#fb923c',
    soft: 'rgba(251,146,60,0.14)',
    badgeClass: 'border-orange-400/30 bg-orange-500/10 text-orange-300',
    textClass: 'text-orange-300',
  },
  MEDIUM: {
    label: 'Medium',
    color: '#facc15',
    soft: 'rgba(250,204,21,0.14)',
    badgeClass: 'border-amber-400/30 bg-amber-500/10 text-amber-200',
    textClass: 'text-amber-200',
  },
};

export const FINDING_TYPE_META: Record<FindingType, { label: string; shortLabel: string; icon: LucideIcon; badgeClass: string }> = {
  ESCALATION_PATH: {
    label: 'Escalation path',
    shortLabel: 'Path',
    icon: GitBranch,
    badgeClass: 'border-cyan-400/25 bg-cyan-500/10 text-cyan-200',
  },
  CYCLE: {
    label: 'Circular inheritance',
    shortLabel: 'Cycle',
    icon: RefreshCw,
    badgeClass: 'border-amber-400/25 bg-amber-500/10 text-amber-200',
  },
  SHADOW_ADMIN: {
    label: 'Shadow admin',
    shortLabel: 'Shadow admin',
    icon: Crown,
    badgeClass: 'border-violet-400/25 bg-violet-500/10 text-violet-200',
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

/** Accent color for graph nodes. Sensitive resources are tinted by their sensitivity. */
export function nodeAccent(node: { nodeType: NodeType; sensitivity: Sensitivity }): string {
  if (node.nodeType === 'RESOURCE' && node.sensitivity !== 'LOW') {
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

export { CircleAlert };
