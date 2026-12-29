import type { QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { UNAUTHORIZED_EVENT, api, type RegisterInput } from './api';
import type { AuthResponse, User, Workspace } from './types';

const LEGACY_STORAGE_KEY = 'rbac.auth.v1';

type AuthStatus = 'checking' | 'authenticated' | 'anonymous';

export interface AuthValue {
  status: AuthStatus;
  user: User | null;
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  activeWorkspace: Workspace | null;
  demoEnabled: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  startDemo: () => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  setActiveWorkspace: (workspaceId: string) => void;
}

interface AuthState {
  status: AuthStatus;
  user: User | null;
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  demoEnabled: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  startDemo: () => Promise<void>;
  logout: () => Promise<void>;
  setActiveWorkspace: (workspaceId: string) => void;
  clearSession: () => void;
  refreshSession: () => Promise<void>;
}

function resolveActiveWorkspaceId(
  candidate: string | null | undefined,
  workspaces: Workspace[],
): string | null {
  return candidate && workspaces.some((workspace) => workspace.id === candidate)
    ? candidate
    : (workspaces[0]?.id ?? null);
}

let activeQueryClient: QueryClient | null = null;
let unauthorizedListenerBound = false;

export const useAuthStore = create<AuthState>((set, get) => {
  const applySession = (response: AuthResponse, preserveActiveWorkspace = false) => {
    const current = get();
    const activeWorkspaceId = resolveActiveWorkspaceId(
      preserveActiveWorkspace ? current.activeWorkspaceId : response.activeWorkspaceId,
      response.workspaces,
    );
    activeQueryClient?.clear();
    set({
      status: 'authenticated',
      user: response.user,
      workspaces: response.workspaces,
      activeWorkspaceId,
    });
  };

  const clearSession = () => {
    activeQueryClient?.clear();
    set({
      status: 'anonymous',
      user: null,
      workspaces: [],
      activeWorkspaceId: null,
    });
  };

  return {
    status: 'checking',
    user: null,
    workspaces: [],
    activeWorkspaceId: null,
    demoEnabled: true,

    login: async (email, password) => {
      const response = await api.login(email, password);
      applySession(response);
    },

    register: async (input) => {
      const response = await api.register(input);
      applySession(response);
    },

    startDemo: async () => {
      const response = await api.demoLogin();
      applySession(response);
    },

    logout: async () => {
      try {
        await api.logout();
      } finally {
        clearSession();
      }
    },

    setActiveWorkspace: (workspaceId) => {
      const current = get();
      if (!current.user) return;
      if (!current.workspaces.some((workspace) => workspace.id === workspaceId)) return;
      if (current.activeWorkspaceId === workspaceId) return;
      set({ activeWorkspaceId: workspaceId });
    },

    clearSession,

    refreshSession: async () => {
      try {
        const me = await api.me();
        const current = get();
        const workspaces = me.workspaces;
        const activeWorkspaceId = resolveActiveWorkspaceId(current.activeWorkspaceId, workspaces);
        set({
          status: 'authenticated',
          user: me.user,
          workspaces,
          activeWorkspaceId,
        });
      } catch {
        // Refresh already attempted through the API client; sign out on any failure.
        get().clearSession();
      }
    },
  };
});

function handleUnauthorized(): void {
  if (useAuthStore.getState().status !== 'anonymous') {
    useAuthStore.getState().clearSession();
  }
}

/**
 * Connects the auth store to the query cache, loads public auth configuration, cleans up any
 * legacy token storage, and revalidates a cookie-backed session in the background.
 */
export function initAuth(client: QueryClient): void {
  activeQueryClient = client;
  if (!unauthorizedListenerBound) {
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    unauthorizedListenerBound = true;
  }
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Storage can be unavailable in private browsing.
  }
  void api
    .config()
    .then((config) => {
      useAuthStore.setState({ demoEnabled: config.demoEnabled });
    })
    .catch(() => {
      // Keep the default until the API responds; the backend still enforces the gate.
    });
  void useAuthStore.getState().refreshSession();
}

export function useAuth(): AuthValue {
  const state = useAuthStore(
    useShallow((current) => ({
      status: current.status,
      user: current.user,
      workspaces: current.workspaces,
      activeWorkspaceId: current.activeWorkspaceId,
      demoEnabled: current.demoEnabled,
      login: current.login,
      register: current.register,
      startDemo: current.startDemo,
      logout: current.logout,
      refreshSession: current.refreshSession,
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
