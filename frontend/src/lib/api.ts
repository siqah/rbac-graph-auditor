import type {
  AnalysisResponse,
  AuditLogEntry,
  AuthConfig,
  AuthResponse,
  Connector,
  ConnectorSyncResponse,
  CreateConnectorInput,
  DemoLoadResponse,
  DriftReport,
  EvidenceReport,
  GraphResponse,
  IngestResponse,
  MeResponse,
  Member,
  MemberRole,
  PageResponse,
  SimulationRequest,
  SimulationResponse,
  Snapshot,
} from './types';

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export const UNAUTHORIZED_EVENT = 'rbac:unauthorized';

const AUTH_FLOW_PATHS = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/demo',
  '/api/auth/refresh',
  '/api/auth/logout',
  '/api/auth/config',
];

let refreshPromise: Promise<boolean> | null = null;

function isAuthFlow(path: string): boolean {
  return AUTH_FLOW_PATHS.some((prefix) => path.startsWith(prefix));
}

/**
 * Refreshes the session through the HttpOnly refresh cookie. Concurrent 401 responses share
 * one in-flight request so a rotating refresh token is never consumed twice.
 */
function refreshSessionCookie(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

function defaultMessage(status: number): string {
  switch (status) {
    case 400:
      return 'The request was not valid.';
    case 401:
      return 'Your session has expired. Please sign in again.';
    case 403:
      return 'You do not have permission to do that.';
    case 404:
      return 'We could not find what you were looking for.';
    case 409:
      return 'That conflicts with existing data.';
    case 413:
      return 'That file is too large. The maximum upload size is 5 MB.';
    case 429:
      return 'Too many requests. Please wait a moment and try again.';
    case 502:
      return 'The provider request failed. Check the credentials and try again.';
    default:
      return 'Something went wrong. Please try again.';
  }
}

async function send(path: string, options: RequestInit): Promise<Response> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  try {
    return await fetch(path, { ...options, headers, credentials: 'include' });
  } catch {
    throw new ApiError('Cannot reach the API server. Check your connection and try again.', 0);
  }
}

async function readBody(response: Response): Promise<unknown> {
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    return response.json().catch(() => null);
  }
  if (response.status !== 204) {
    return response.text().catch(() => null);
  }
  return null;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const authFlow = isAuthFlow(path);
  let response = await send(path, options);

  if (response.status === 401 && !authFlow) {
    const refreshed = await refreshSessionCookie();
    if (refreshed) {
      response = await send(path, options);
    }
  }

  const body = await readBody(response);

  if (!response.ok) {
    let message = defaultMessage(response.status);
    if (body && typeof body === 'object' && 'message' in body) {
      const candidate = (body as { message?: unknown }).message;
      if (typeof candidate === 'string' && candidate.trim().length > 0) {
        message = candidate;
      }
    } else if (typeof body === 'string' && body.trim().length > 0 && body.length < 300) {
      message = body.trim();
    }
    if (response.status === 401 && !authFlow) {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    }
    throw new ApiError(message, response.status);
  }

  return body as T;
}

function jsonBody(value: unknown): string {
  return JSON.stringify(value);
}

export interface DownloadedFile {
  fileName: string | null;
  blob: Blob;
}

function parseFileName(disposition: string | null): string | null {
  if (!disposition) return null;
  const match = /filename\*?=(?:UTF-8''|")?([^";]+)"?/i.exec(disposition);
  if (!match) return null;
  const raw = match[1].trim();
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

async function requestBlob(path: string, accept: string): Promise<DownloadedFile> {
  const options: RequestInit = { method: 'GET', headers: { Accept: accept } };
  let response = await send(path, options);
  if (response.status === 401) {
    const refreshed = await refreshSessionCookie();
    if (refreshed) {
      response = await send(path, options);
    }
  }
  if (!response.ok) {
    const body = await readBody(response);
    let message = defaultMessage(response.status);
    if (body && typeof body === 'object' && 'message' in body) {
      const candidate = (body as { message?: unknown }).message;
      if (typeof candidate === 'string' && candidate.trim().length > 0) {
        message = candidate;
      }
    }
    if (response.status === 401) {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    }
    throw new ApiError(message, response.status);
  }
  return {
    fileName: parseFileName(response.headers.get('content-disposition')),
    blob: await response.blob(),
  };
}

export interface RegisterInput {
  email: string;
  password: string;
  displayName?: string;
  workspaceName: string;
}

export interface IngestInput {
  file: File;
  label: string;
  format?: 'json' | 'csv' | 'pdf';
}

export const api = {
  config(): Promise<AuthConfig> {
    return request<AuthConfig>('/api/auth/config');
  },

  login(email: string, password: string): Promise<AuthResponse> {
    return request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: jsonBody({ email, password }),
    });
  },

  register(input: RegisterInput): Promise<AuthResponse> {
    return request<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: jsonBody(input),
    });
  },

  demoLogin(): Promise<AuthResponse> {
    return request<AuthResponse>('/api/auth/demo', { method: 'POST' });
  },

  logout(): Promise<void> {
    return request<void>('/api/auth/logout', { method: 'POST' });
  },

  me(): Promise<MeResponse> {
    return request<MeResponse>('/api/auth/me');
  },

  async listSnapshots(workspaceId: string): Promise<Snapshot[]> {
    const page = await request<PageResponse<Snapshot>>(`/api/workspaces/${workspaceId}/snapshots`);
    return page.items;
  },

  getSnapshot(snapshotId: string): Promise<Snapshot> {
    return request<Snapshot>(`/api/snapshots/${snapshotId}`);
  },

  getGraph(snapshotId: string): Promise<GraphResponse> {
    return request<GraphResponse>(`/api/snapshots/${snapshotId}/graph`);
  },

  getAnalysis(snapshotId: string): Promise<AnalysisResponse> {
    return request<AnalysisResponse>(`/api/snapshots/${snapshotId}/analysis`);
  },

  ingest(workspaceId: string, input: IngestInput): Promise<IngestResponse> {
    const form = new FormData();
    form.append('file', input.file);
    form.append('label', input.label);
    if (input.format) {
      form.append('format', input.format);
    }
    return request<IngestResponse>(`/api/workspaces/${workspaceId}/snapshots`, {
      method: 'POST',
      body: form,
    });
  },

  loadDemo(workspaceId: string): Promise<DemoLoadResponse> {
    return request<DemoLoadResponse>(`/api/workspaces/${workspaceId}/snapshots/demo`, {
      method: 'POST',
    });
  },

  simulate(snapshotId: string, simulation: SimulationRequest): Promise<SimulationResponse> {
    return request<SimulationResponse>(`/api/snapshots/${snapshotId}/simulate`, {
      method: 'POST',
      body: jsonBody(simulation),
    });
  },

  drift(workspaceId: string, baseId: string, compareId: string): Promise<DriftReport> {
    const query = new URLSearchParams({ base: baseId, compare: compareId });
    return request<DriftReport>(`/api/workspaces/${workspaceId}/drift?${query.toString()}`);
  },

  async listConnectors(workspaceId: string): Promise<Connector[]> {
    const query = new URLSearchParams({ workspaceId });
    const page = await request<PageResponse<Connector>>(`/api/connectors?${query.toString()}`);
    return page.items;
  },

  createConnector(input: CreateConnectorInput): Promise<Connector> {
    return request<Connector>('/api/connectors', {
      method: 'POST',
      body: jsonBody(input),
    });
  },

  syncConnector(connectorId: string): Promise<ConnectorSyncResponse> {
    return request<ConnectorSyncResponse>(`/api/connectors/${connectorId}/sync`, {
      method: 'POST',
    });
  },

  deleteConnector(connectorId: string): Promise<void> {
    return request<void>(`/api/connectors/${connectorId}`, {
      method: 'DELETE',
    });
  },

  async listMembers(workspaceId: string): Promise<Member[]> {
    const page = await request<PageResponse<Member>>(`/api/workspaces/${workspaceId}/members`);
    return page.items;
  },

  addMember(workspaceId: string, input: { email: string; role: MemberRole }): Promise<Member> {
    return request<Member>(`/api/workspaces/${workspaceId}/members`, {
      method: 'POST',
      body: jsonBody(input),
    });
  },

  updateMemberRole(workspaceId: string, userId: string, role: MemberRole): Promise<Member> {
    return request<Member>(`/api/workspaces/${workspaceId}/members/${userId}`, {
      method: 'PATCH',
      body: jsonBody({ role }),
    });
  },

  removeMember(workspaceId: string, userId: string): Promise<void> {
    return request<void>(`/api/workspaces/${workspaceId}/members/${userId}`, {
      method: 'DELETE',
    });
  },

  async listAuditLogs(workspaceId: string, limit = 50): Promise<AuditLogEntry[]> {
    const query = new URLSearchParams({ size: String(limit) });
    const page = await request<PageResponse<AuditLogEntry>>(
      `/api/workspaces/${workspaceId}/audit-logs?${query.toString()}`,
    );
    return page.items;
  },

  getEvidence(snapshotId: string): Promise<EvidenceReport> {
    return request<EvidenceReport>(`/api/snapshots/${snapshotId}/evidence`);
  },

  exportEvidenceCsv(snapshotId: string): Promise<DownloadedFile> {
    return requestBlob(`/api/snapshots/${snapshotId}/evidence.csv`, 'text/csv');
  },
};
