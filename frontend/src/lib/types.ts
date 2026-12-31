export type NodeType = 'USER' | 'GROUP' | 'ROLE' | 'POLICY' | 'RESOURCE';
export type Sensitivity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type EdgeType = 'MEMBER_OF' | 'ASSUMES' | 'GRANTS' | 'CAN_READ' | 'CAN_WRITE' | 'CAN_DELETE' | 'CAN_ADMIN';
export type FindingType = 'ESCALATION_PATH' | 'CYCLE' | 'SHADOW_ADMIN';
export type Severity = 'CRITICAL' | 'HIGH' | 'MEDIUM';
export type MemberRole = 'OWNER' | 'EDITOR' | 'VIEWER';
export type ConnectorType = 'AWS_IAM' | 'GITHUB_ORG';

export interface User {
  id: string;
  email: string;
  displayName: string;
}

export interface Workspace {
  id: string;
  name: string;
  role: MemberRole;
}

export interface Member {
  userId: string;
  email: string;
  displayName: string;
  role: MemberRole;
  joinedAt: string;
}

export interface AuthResponse {
  user: User;
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
}

export interface AuthConfig {
  demoEnabled: boolean;
}

export interface MeResponse {
  user: User;
  workspaces: Workspace[];
}

export interface PageResponse<T> {
  items: T[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface Snapshot {
  id: string;
  workspaceId: string;
  label: string;
  totalNodes: number;
  totalEdges: number;
  source: string;
  createdAt: string;
}

export interface GraphNode {
  externalId: string;
  nodeType: NodeType;
  sensitivity: Sensitivity;
  label: string;
}

export interface GraphEdge {
  id: number;
  source: string;
  target: string;
  edgeType: EdgeType;
}

export interface GraphResponse {
  snapshotId: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface PathNode {
  externalId: string;
  nodeType: NodeType;
  sensitivity: Sensitivity;
  label: string;
}

export interface PathEdge {
  source: string;
  target: string;
  edgeType: EdgeType;
}

export interface FindingPath {
  nodes: PathNode[];
  edges: PathEdge[];
}

export interface Finding {
  id: string;
  key: string;
  findingType: FindingType;
  severity: Severity;
  sourceExternalId: string;
  targetExternalId: string | null;
  path: FindingPath;
  title: string;
  description: string;
  createdAt: string;
}

export interface BlastRadiusEntry {
  rank: number;
  externalId: string;
  label: string;
  reachableResources: number;
  criticalResources: number;
  highResources: number;
  mediumResources: number;
  lowResources: number;
  reachableRoles: number;
  reachableNodes: number;
}

export interface AnalysisSummary {
  totalNodes: number;
  totalEdges: number;
  userCount: number;
  criticalResourceCount: number;
  totalFindings: number;
  criticalFindings: number;
  highFindings: number;
  mediumFindings: number;
  escalationPaths: number;
  criticalEscalationPaths: number;
  highEscalationPaths: number;
  cycles: number;
  shadowAdmins: number;
}

export interface AnalysisResponse {
  snapshot: Snapshot;
  summary: AnalysisSummary;
  findings: Finding[];
  blastRadius: BlastRadiusEntry[];
}

export interface IngestResponse {
  snapshot: Snapshot;
  warnings: string[];
  summary: AnalysisSummary;
}

export interface Connector {
  id: string;
  workspaceId: string;
  name: string;
  type: ConnectorType;
  summary: Record<string, unknown>;
  createdAt: string;
  lastSyncedAt: string | null;
  lastSnapshotId: string | null;
}

export interface CreateConnectorInput {
  workspaceId: string;
  name: string;
  type: ConnectorType;
  config: Record<string, string>;
}

export interface ConnectorSyncResponse {
  connector: Connector;
  snapshot: Snapshot;
  warnings: string[];
  summary: AnalysisSummary;
  drift: DriftSummary | null;
}

export interface DemoLoadResponse {
  snapshots: Snapshot[];
}

export interface SimulationRequest {
  removedEdgeIds: number[];
  addedEdges?: { source: string; target: string; edgeType: EdgeType }[];
}

export interface BlastRadiusChange {
  externalId: string;
  label: string;
  beforeResources: number;
  afterResources: number;
  deltaResources: number;
  beforeCriticalResources: number;
  afterCriticalResources: number;
  deltaCriticalResources: number;
}

export interface SimulationResponse {
  snapshotId: string;
  removedEdgeIds: number[];
  addedEdges: { source: string; target: string; edgeType: EdgeType }[];
  baseline: AnalysisSummary;
  simulated: AnalysisSummary;
  persistingFindingCount: number;
  resolvedFindings: Finding[];
  introducedFindings: Finding[];
  simulatedFindings: Finding[];
  blastRadiusChanges: BlastRadiusChange[];
}

export interface DriftEdge {
  source: string;
  target: string;
  edgeType: EdgeType;
  sourceLabel: string;
  targetLabel: string;
}

export interface DriftNode {
  externalId: string;
  nodeType: NodeType;
  sensitivity: Sensitivity;
  label: string;
}

export interface ChangedNode {
  externalId: string;
  beforeNodeType: NodeType;
  beforeSensitivity: Sensitivity;
  beforeLabel: string;
  afterNodeType: NodeType;
  afterSensitivity: Sensitivity;
  afterLabel: string;
}

export interface DriftFinding {
  finding: Finding;
  triggeringEdges: DriftEdge[];
}

export interface DriftSummary {
  addedNodeCount: number;
  removedNodeCount: number;
  changedNodeCount: number;
  addedEdgeCount: number;
  removedEdgeCount: number;
  newFindingCount: number;
  resolvedFindingCount: number;
  persistingFindingCount: number;
  newEscalationPathCount: number;
  newCriticalEscalationPathCount: number;
  newHighEscalationPathCount: number;
  newCycleCount: number;
  newShadowAdminCount: number;
  resolvedEscalationPathCount: number;
  resolvedCycleCount: number;
  resolvedShadowAdminCount: number;
  newCriticalFindingCount: number;
  resolvedCriticalFindingCount: number;
}

export interface DriftReport {
  base: Snapshot;
  compare: Snapshot;
  summary: DriftSummary;
  addedNodes: DriftNode[];
  removedNodes: DriftNode[];
  changedNodes: ChangedNode[];
  addedEdges: DriftEdge[];
  removedEdges: DriftEdge[];
  newFindings: DriftFinding[];
  resolvedFindings: DriftFinding[];
}

export interface AuditLogEntry {
  id: string;
  workspaceId: string;
  actorUserId: string | null;
  actorLabel: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface EvidenceReport {
  generatedAt: string;
  workspace: { id: string; name: string };
  generatedBy: {
    userId: string;
    email: string;
    displayName: string;
    role: MemberRole;
  };
  snapshot: Snapshot;
  summary: AnalysisSummary;
  findings: Finding[];
  blastRadius: BlastRadiusEntry[];
}
