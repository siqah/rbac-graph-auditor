import { useOutletContext } from 'react-router-dom';
import type { Snapshot, Workspace } from './types';

export interface ShellContextValue {
  workspace: Workspace;
  snapshots: Snapshot[];
  snapshotsLoading: boolean;
  snapshotsError: string | null;
  refetchSnapshots: () => void;
  selectedSnapshot: Snapshot | null;
  selectedSnapshotId: string | null;
  selectSnapshot: (id: string) => void;
}

export function useShell(): ShellContextValue {
  return useOutletContext<ShellContextValue>();
}
