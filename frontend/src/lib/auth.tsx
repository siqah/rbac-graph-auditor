import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, UNAUTHORIZED_EVENT, api, setAuthToken, type RegisterInput } from './api';
import type { AuthResponse, User, Workspace } from './types';

const STORAGE_KEY = 'rbac.auth.v1';

interface StoredAuth {
  token: string;
  user: User;
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
}

type AuthStatus = 'authenticated' | 'anonymous';

interface AuthContextValue {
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

const AuthContext = createContext<AuthContextValue | null>(null);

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
    // Storage can be unavailable in private browsing; the session still works in memory.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [auth, setAuth] = useState<StoredAuth | null>(() => {
    const stored = readStoredAuth();
    if (stored) {
      setAuthToken(stored.token);
    }
    return stored;
  });
  const authRef = useRef(auth);
  authRef.current = auth;

  const clearSession = useCallback(() => {
    setAuthToken(null);
    persistAuth(null);
    setAuth(null);
    queryClient.clear();
  }, [queryClient]);

  const applyAuth = useCallback(
    (response: AuthResponse) => {
      const workspaceIds = new Set(response.workspaces.map((workspace) => workspace.id));
      const activeWorkspaceId =
        response.activeWorkspaceId && workspaceIds.has(response.activeWorkspaceId)
          ? response.activeWorkspaceId
          : (response.workspaces[0]?.id ?? null);
      const next: StoredAuth = {
        token: response.token,
        user: response.user,
        workspaces: response.workspaces,
        activeWorkspaceId,
      };
      queryClient.clear();
      setAuthToken(next.token);
      persistAuth(next);
      setAuth(next);
    },
    [queryClient],
  );

  // Validate a restored session in the background and refresh the cached profile.
  useEffect(() => {
    if (!authRef.current) return;
    let cancelled = false;
    api
      .me()
      .then((me) => {
        if (cancelled) return;
        const current = authRef.current;
        if (!current) return;
        const workspaceIds = new Set(me.workspaces.map((workspace) => workspace.id));
        const activeWorkspaceId =
          current.activeWorkspaceId && workspaceIds.has(current.activeWorkspaceId)
            ? current.activeWorkspaceId
            : (me.workspaces[0]?.id ?? null);
        const next: StoredAuth = {
          token: current.token,
          user: me.user,
          workspaces: me.workspaces,
          activeWorkspaceId,
        };
        setAuthToken(next.token);
        persistAuth(next);
        setAuth(next);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          clearSession();
        }
      });
    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  // Any 401 from an authenticated request ends the session.
  useEffect(() => {
    const onUnauthorized = () => {
      if (authRef.current) {
        clearSession();
      }
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [clearSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      const response = await api.login(email, password);
      applyAuth(response);
    },
    [applyAuth],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const response = await api.register(input);
      applyAuth(response);
    },
    [applyAuth],
  );

  const startDemo = useCallback(async () => {
    const response = await api.demoLogin();
    applyAuth(response);
  }, [applyAuth]);

  const logout = useCallback(() => {
    clearSession();
  }, [clearSession]);

  const setActiveWorkspace = useCallback((workspaceId: string) => {
    const current = authRef.current;
    if (!current) return;
    if (!current.workspaces.some((workspace) => workspace.id === workspaceId)) return;
    if (current.activeWorkspaceId === workspaceId) return;
    const next: StoredAuth = { ...current, activeWorkspaceId: workspaceId };
    persistAuth(next);
    setAuth(next);
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const activeWorkspace =
      auth?.workspaces.find((workspace) => workspace.id === auth.activeWorkspaceId) ??
      auth?.workspaces[0] ??
      null;
    return {
      status: auth ? 'authenticated' : 'anonymous',
      user: auth?.user ?? null,
      workspaces: auth?.workspaces ?? [],
      activeWorkspaceId: activeWorkspace?.id ?? null,
      activeWorkspace,
      login,
      register,
      startDemo,
      logout,
      setActiveWorkspace,
    };
  }, [auth, login, register, startDemo, logout, setActiveWorkspace]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
