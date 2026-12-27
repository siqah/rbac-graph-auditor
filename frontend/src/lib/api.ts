import type {
  AnalysisResponse,
  AuthResponse,
  DemoLoadResponse,
  DriftReport,
  GraphResponse,
  IngestResponse,
  MeResponse,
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

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export const UNAUTHORIZED_EVENT = 'rbac:unauthorized';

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
    case 413:
      return 'That file is too large. The maximum upload size is 5 MB.';
    default:
      return 'Something went wrong. Please try again.';
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(path, { ...options, headers });
  } catch {
    throw new ApiError('Cannot reach the API server. Check your connection and try again.', 0);
  }

  const contentType = response.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');
  let body: unknown = null;
  if (isJson) {
    body = await response.json().catch(() => null);
  } else if (response.status !== 204) {
    body = await response.text().catch(() => null);
  }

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
    if (response.status === 401 && authToken) {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    }
    throw new ApiError(message, response.status);
  }

  return body as T;
}

function jsonBody(value: unknown): string {
  return JSON.stringify(value);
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
  format?: 'json' | 'csv';
}

export const api = {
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

  me(): Promise<MeResponse> {
    return request<MeResponse>('/api/auth/me');
  },

  listSnapshots(workspaceId: string): Promise<Snapshot[]> {
    return request<Snapshot[]>(`/api/workspaces/${workspaceId}/snapshots`);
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
};
