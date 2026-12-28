import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';
import { api } from './api';
import { useAuth } from './auth';
import type { Snapshot, Workspace } from './types';
import { errorMessage } from './utils';

const EMPTY_SNAPSHOTS: Snapshot[] = [];

interface ShellStoreState {
  selectedByWorkspace: Record<string, string>;
  selectSnapshot: (workspaceId: string, snapshotId: string) => void;
}

function snapshotStorageKey(workspaceId: string): string {
  return `rbac.snapshot.v1.${workspaceId}`;
}

function readStoredSnapshot(workspaceId: string): string | null {
  try {
    return window.localStorage.getItem(snapshotStorageKey(workspaceId));
  } catch {
    return null;
  }
}

function persistSnapshot(workspaceId: string, snapshotId: string): void {
  try {
    window.localStorage.setItem(snapshotStorageKey(workspaceId), snapshotId);
  } catch {
    // Storage can be unavailable; the in-memory selection remains valid for this session.
  }
}

export const useShellStore = create<ShellStoreState>((set) => ({
  selectedByWorkspace: {},
  selectSnapshot: (workspaceId, snapshotId) => {
    if (!workspaceId) return;
    set((state) => ({
      selectedByWorkspace: { ...state.selectedByWorkspace, [workspaceId]: snapshotId },
    }));
    persistSnapshot(workspaceId, snapshotId);
  },
}));

export interface ShellValue {
  workspace: Workspace;
  snapshots: Snapshot[];
  snapshotsLoading: boolean;
  snapshotsError: string | null;
  refetchSnapshots: () => void;
  selectedSnapshot: Snapshot | null;
  selectedSnapshotId: string | null;
  selectSnapshot: (id: string) => void;
}

export interface ShellDataValue extends Omit<ShellValue, 'workspace'> {
  workspace: Workspace | null;
}

/**
 * Resolves the active workspace, its snapshots, and the effective snapshot
 * selection. The selection follows the order: explicit store selection,
 * persisted workspace selection, then the newest snapshot.
 */
export function useShellData(): ShellDataValue {
  const { activeWorkspace } = useAuth();
  const workspace = activeWorkspace;
  const workspaceId = workspace?.id ?? '';

  const snapshotsQuery = useQuery({
    queryKey: ['snapshots', workspaceId],
    queryFn: () => api.listSnapshots(workspaceId),
    enabled: !!workspaceId,
  });
  const snapshots = snapshotsQuery.data ?? EMPTY_SNAPSHOTS;

  const explicitId = useShellStore((state) =>
    workspaceId ? state.selectedByWorkspace[workspaceId] : undefined,
  );
  const selectInStore = useShellStore((state) => state.selectSnapshot);

  const selectedSnapshot = useMemo(() => {
    if (snapshots.length === 0) return null;
    const explicit = explicitId
      ? snapshots.find((snapshot) => snapshot.id === explicitId)
      : undefined;
    if (explicit) return explicit;
    const stored = workspaceId ? readStoredSnapshot(workspaceId) : null;
    const storedMatch = stored ? snapshots.find((snapshot) => snapshot.id === stored) : undefined;
    return storedMatch ?? snapshots[0];
  }, [snapshots, explicitId, workspaceId]);

  const selectSnapshot = useCallback(
    (id: string) => {
      selectInStore(workspaceId, id);
    },
    [selectInStore, workspaceId],
  );

  const refetchSnapshots = useCallback(() => {
    void snapshotsQuery.refetch();
  }, [snapshotsQuery]);

  return {
    workspace,
    snapshots,
    snapshotsLoading: snapshotsQuery.isLoading,
    snapshotsError: snapshotsQuery.isError ? errorMessage(snapshotsQuery.error) : null,
    refetchSnapshots,
    selectedSnapshot,
    selectedSnapshotId: selectedSnapshot?.id ?? null,
    selectSnapshot,
  };
}

export function useShell(): ShellValue {
  const data = useShellData();
  if (!data.workspace) {
    throw new Error('useShell must be used inside an authenticated workspace.');
  }
  return { ...data, workspace: data.workspace };
}
