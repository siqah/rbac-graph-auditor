import type {
  AnalysisSummary,
  AuditLogEntry,
  BlastRadiusEntry,
  EvidenceReport,
  Finding,
  Member,
  Snapshot,
  User,
  Workspace,
} from '../lib/types';

export const WORKSPACE_ID = '11111111-1111-4111-8111-111111111111';
export const SNAPSHOT_ID = '22222222-2222-4222-8222-222222222222';

export const ownerUser: User = {
  id: 'user-owner',
  email: 'owner@example.com',
  displayName: 'Olivia Owner',
};

export const viewerUser: User = {
  id: 'user-viewer',
  email: 'viewer@example.com',
  displayName: 'Victor Viewer',
};

export function makeWorkspace(role: Workspace['role'] = 'OWNER'): Workspace {
  return { id: WORKSPACE_ID, name: 'Audit Workspace', role };
}

export const members: Member[] = [
  {
    userId: ownerUser.id,
    email: ownerUser.email,
    displayName: ownerUser.displayName,
    role: 'OWNER',
    joinedAt: '2026-01-10T09:00:00Z',
  },
  {
    userId: 'user-editor',
    email: 'editor@example.com',
    displayName: 'Elena Editor',
    role: 'EDITOR',
    joinedAt: '2026-02-11T10:00:00Z',
  },
  {
    userId: viewerUser.id,
    email: viewerUser.email,
    displayName: viewerUser.displayName,
    role: 'VIEWER',
    joinedAt: '2026-03-12T11:00:00Z',
  },
];

export const snapshot: Snapshot = {
  id: SNAPSHOT_ID,
  workspaceId: WORKSPACE_ID,
  label: 'Q4 Production Export',
  totalNodes: 12,
  totalEdges: 18,
  source: 'upload_json',
  createdAt: '2026-06-15T12:00:00Z',
};

export const summary: AnalysisSummary = {
  totalNodes: 12,
  totalEdges: 18,
  userCount: 4,
  criticalResourceCount: 2,
  totalFindings: 1,
  criticalFindings: 1,
  highFindings: 0,
  mediumFindings: 0,
  escalationPaths: 1,
  criticalEscalationPaths: 1,
  highEscalationPaths: 0,
  cycles: 0,
  shadowAdmins: 0,
};

export const finding: Finding = {
  id: 'finding-1',
  key: 'ESCALATION_PATH:abc123',
  findingType: 'ESCALATION_PATH',
  severity: 'CRITICAL',
  sourceExternalId: 'user:alice',
  targetExternalId: 'resource:prod_db',
  path: {
    nodes: [
      { externalId: 'user:alice', nodeType: 'USER', sensitivity: 'LOW', label: 'Alice' },
      { externalId: 'role:admin', nodeType: 'ROLE', sensitivity: 'CRITICAL', label: 'Admin' },
      { externalId: 'resource:prod_db', nodeType: 'RESOURCE', sensitivity: 'CRITICAL', label: 'Prod DB' },
    ],
    edges: [
      { source: 'user:alice', target: 'role:admin', edgeType: 'ASSUMES' },
      { source: 'role:admin', target: 'resource:prod_db', edgeType: 'CAN_ADMIN' },
    ],
  },
  title: 'Privilege escalation: Alice to Prod DB',
  description: 'Alice can reach Prod DB through Admin.',
  createdAt: '2026-06-15T12:00:00Z',
};

export const blastRadius: BlastRadiusEntry[] = [
  {
    rank: 1,
    externalId: 'user:alice',
    label: 'Alice',
    reachableResources: 5,
    criticalResources: 2,
    highResources: 1,
    mediumResources: 1,
    lowResources: 1,
    reachableRoles: 2,
    reachableNodes: 7,
  },
];

export function makeEvidenceReport(role: EvidenceReport['generatedBy']['role'] = 'VIEWER'): EvidenceReport {
  return {
    generatedAt: '2026-06-16T08:00:00Z',
    workspace: { id: WORKSPACE_ID, name: 'Audit Workspace' },
    generatedBy: {
      userId: ownerUser.id,
      email: ownerUser.email,
      displayName: ownerUser.displayName,
      role,
    },
    snapshot,
    summary,
    findings: [finding],
    blastRadius,
  };
}

export const auditEntries: AuditLogEntry[] = [
  {
    id: 'audit-1',
    workspaceId: WORKSPACE_ID,
    actorUserId: ownerUser.id,
    actorLabel: ownerUser.email,
    action: 'workspace.created',
    entityType: 'workspace',
    entityId: WORKSPACE_ID,
    summary: 'Workspace Audit Workspace created',
    metadata: { name: 'Audit Workspace' },
    createdAt: '2026-06-15T12:00:00Z',
  },
  {
    id: 'audit-2',
    workspaceId: WORKSPACE_ID,
    actorUserId: null,
    actorLabel: 'system',
    action: 'drift.critical_findings',
    entityType: 'snapshot',
    entityId: SNAPSHOT_ID,
    summary: '1 critical drift finding detected',
    metadata: { count: 1, snapshotId: SNAPSHOT_ID },
    createdAt: '2026-06-15T12:05:00Z',
  },
];
