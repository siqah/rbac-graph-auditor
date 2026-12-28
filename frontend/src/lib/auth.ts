import type { QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { ApiError, UNAUTHORIZED_EVENT, api, setAuthToken, type RegisterInput } from './api';
import type { User, Workspace } from './types';

const STORAGE_KEY = 'rbac.auth.v1';

interface StoredAuth {
  token: string;
  user: User;
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
}

type AuthStatus = 'authenticated' | 'anonymous';

export interface AuthValue {
  status: AuthStatus;
  user: User | null;
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  activeWorkspace: Workspace | null;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  startDemo: () => Promise<void>;
  logout: () => void;
  setActiveWorkspace: (workspaceId: string) => void;
}

interface AuthState {
  status: AuthStatus;
  token: string | null;
  user: User | null;
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  startDemo: () => Promise<void>;
  logout: () => void;
  setActiveWorkspace: (workspaceId: string) => void;
  clearSession: () => void;
  refreshSession: () => Promise<void>;
}

function readStoredAuth(): StoredAuth | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuth>;
    if (
      !parsed ||
      typeof parsed.token !== 'string' ||
      !parsed.user ||
      typeof parsed.user.id !== 'string' ||
      !Array.isArray(parsed.workspaces)
    ) {
      return null;
    }
    const workspaces = parsed.workspaces.filter(
      (workspace): workspace is Workspace =>
        !!workspace && typeof workspace.id === 'string' && typeof workspace.name === 'string',
    );
    const activeWorkspaceId =
      typeof parsed.activeWorkspaceId === 'string' &&
      workspaces.some((workspace) => workspace.id === parsed.activeWorkspaceId)
        ? parsed.activeWorkspaceId
        : (workspaces[0]?.id ?? null);
    return { token: parsed.token, user: parsed.user, workspaces, activeWorkspaceId };
  } catch {
    return null;
  }
}

function persistAuth(auth: StoredAuth | null): void {
  try {
    if (auth) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(auth));
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Storage can be unavailable in private browsing; the session remains in memory.
  }
}

function resolveActiveWorkspaceId(
  candidate: string | null | undefined,
  workspaces: Workspace[],
): string | null {
  return candidate && workspaces.some((workspace) => workspace.id === candidate)
    ? candidate
    : (workspaces[0]?.id ?? null);
}

function buildStoredAuth(
  token: string,
  user: User,
  workspaces: Workspace[],
  requestedWorkspaceId: string | null | undefined,
): StoredAuth {
  return {
    token,
    user,
    workspaces,
    activeWorkspaceId: resolveActiveWorkspaceId(requestedWorkspaceId, workspaces),
  };
}

const initialAuth = readStoredAuth();
if (initialAuth) {
  setAuthToken(initialAuth.token);
}

let activeQueryClient: QueryClient | null = null;
let unauthorizedListenerBound = false;

export const useAuthStore = create<AuthState>((set, get) => {
  const applySession = (next: StoredAuth) => {
    activeQueryClient?.clear();
    setAuthToken(next.token);
    persistAuth(next);
    set({
      status: 'authenticated',
      token: next.token,
      user: next.user,
      workspaces: next.workspaces,
      activeWorkspaceId: next.activeWorkspaceId,
    });
  };

  const clearSession = () => {
    setAuthToken(null);
    persistAuth(null);
    activeQueryClient?.clear();
    set({
      status: 'anonymous',
      token: null,
      user: null,
      workspaces: [],
      activeWorkspaceId: null,
    });
  };

  return {
    status: initialAuth ? 'authenticated' : 'anonymous',
    token: initialAuth?.token ?? null,
    user: initialAuth?.user ?? null,
    workspaces: initialAuth?.workspaces ?? [],
    activeWorkspaceId: initialAuth?.activeWorkspaceId ?? null,

    login: async (email, password) => {
      const response = await api.login(email, password);
      applySession(
        buildStoredAuth(
          response.token,
          response.user,
          response.workspaces,
          response.activeWorkspaceId,
        ),
      );
    },

    register: async (input) => {
      const response = await api.register(input);
      applySession(
        buildStoredAuth(
          response.token,
          response.user,
          response.workspaces,
          response.activeWorkspaceId,
        ),
      );
    },

    startDemo: async () => {
      const response = await api.demoLogin();
      applySession(
        buildStoredAuth(
          response.token,
          response.user,
          response.workspaces,
          response.activeWorkspaceId,
        ),
      );
    },

    logout: () => {
      clearSession();
    },

    setActiveWorkspace: (workspaceId) => {
      const current = get();
      if (!current.token || !current.user) return;
      if (!current.workspaces.some((workspace) => workspace.id === workspaceId)) return;
      if (current.activeWorkspaceId === workspaceId) return;
      const next: StoredAuth = {
        token: current.token,
        user: current.user,
        workspaces: current.workspaces,
        activeWorkspaceId: workspaceId,
      };
      persistAuth(next);
      set({ activeWorkspaceId: workspaceId });
    },

    clearSession,

    refreshSession: async () => {
      const token = get().token;
      if (!token) return;
      try {
        const me = await api.me();
        const current = get();
        if (current.token !== token) return;
        const next = buildStoredAuth(
          current.token,
          me.user,
          me.workspaces,
          current.activeWorkspaceId,
        );
        setAuthToken(next.token);
        persistAuth(next);
        set({
          status: 'authenticated',
          token: next.token,
          user: next.user,
          workspaces: next.workspaces,
          activeWorkspaceId: next.activeWorkspaceId,
        });
      } catch (error) {
        if (get().token !== token) return;
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          get().clearSession();
        }
      }
    },
  };
});

function handleUnauthorized(): void {
  if (useAuthStore.getState().token) {
    useAuthStore.getState().clearSession();
  }
}

/**
 * Connects the auth store to the query cache, subscribes to unauthorized
 * responses, and revalidates a restored session against the API in the background.
 */
export function initAuth(client: QueryClient): void {
  activeQueryClient = client;
  if (!unauthorizedListenerBound) {
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    unauthorizedListenerBound = true;
  }
  if (useAuthStore.getState().token) {
    void useAuthStore.getState().refreshSession();
  }
}

export function useAuth(): AuthValue {
  const state = useAuthStore(
    useShallow((current) => ({
      status: current.status,
      user: current.user,
      workspaces: current.workspaces,
      activeWorkspaceId: current.activeWorkspaceId,
      login: current.login,
      register: current.register,
      startDemo: current.startDemo,
      logout: current.logout,
      setActiveWorkspace: current.setActiveWorkspace,
    })),
  );
  const activeWorkspace =
    state.workspaces.find((workspace) => workspace.id === state.activeWorkspaceId) ??
    state.workspaces[0] ??
    null;
  return {
    ...state,
    activeWorkspaceId: activeWorkspace?.id ?? null,
    activeWorkspace,
  };
}
