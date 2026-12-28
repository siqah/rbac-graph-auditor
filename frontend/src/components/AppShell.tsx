import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { ShellContextValue } from '../lib/shell';
import type { MemberRole, Snapshot } from '../lib/types';
import { cn, errorMessage, initials, timeAgo } from '../lib/utils';
import { Logo, LogoMark } from './Logo';

const EMPTY_SNAPSHOTS: Snapshot[] = [];

const PAGE_TITLES: Array<{ match: (pathname: string) => boolean; title: string }> = [
  { match: (p) => p === '/app' || p === '/app/', title: 'Access overview' },
  { match: (p) => p.startsWith('/app/graph'), title: 'Graph explorer' },
  { match: (p) => p.startsWith('/app/findings'), title: 'Findings' },
  { match: (p) => p.startsWith('/app/drift'), title: 'Snapshot drift' },
  { match: (p) => p.startsWith('/app/snapshots'), title: 'Snapshots' },
];

const ROLE_BADGE: Record<MemberRole, string> = {
  OWNER: 'border-ink-950 bg-ink-950 text-paper',
  ADMIN: 'border-line-strong bg-mist text-ink-900',
  ANALYST: 'border-line bg-paper text-ink-700',
  VIEWER: 'border-line bg-paper text-ink-500',
};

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

interface NavItem {
  to: string;
  label: string;
  /** Two-digit ledger index rendered in mono before the label. */
  index: string;
  end?: boolean;
  badge?: number;
}

function NavEntry({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group relative flex items-center gap-3 border-b border-line/70 py-2.5 pl-3 pr-2 text-[13px] font-medium transition-colors duration-150',
          isActive
            ? 'bg-mist/70 text-ink-950'
            : 'text-ink-500 hover:bg-mist/40 hover:text-ink-900',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={cn(
              'absolute inset-y-0 left-0 w-[2px] transition-colors',
              isActive ? 'bg-accent-600' : 'bg-transparent',
            )}
            aria-hidden="true"
          />
          <span
            className={cn(
              'w-5 shrink-0 font-mono text-[9.5px] tabular-nums tracking-[0.06em]',
              isActive ? 'text-accent-700' : 'text-ink-400 group-hover:text-ink-600',
            )}
            aria-hidden="true"
          >
            {item.index}
          </span>
          <span className="flex-1 truncate">{item.label}</span>
          {typeof item.badge === 'number' && item.badge > 0 ? (
            <span className="border border-line bg-paper px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none text-ink-800">
              {item.badge}
            </span>
          ) : null}
        </>
      )}
    </NavLink>
  );
}

export function AppShell() {
  const { user, workspaces, activeWorkspace, activeWorkspaceId, setActiveWorkspace, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const workspace = activeWorkspace;
  const workspaceId = workspace?.id ?? '';

  const snapshotsQuery = useQuery({
    queryKey: ['snapshots', workspaceId],
    queryFn: () => api.listSnapshots(workspaceId),
    enabled: !!workspaceId,
  });
  const snapshots = snapshotsQuery.data ?? EMPTY_SNAPSHOTS;

  const [selectedId, setSelectedId] = useState<string | null>(() =>
    workspaceId ? readStoredSnapshot(workspaceId) : null,
  );

  // Reset the in-memory selection as soon as the workspace changes.
  useEffect(() => {
    setSelectedId(workspaceId ? readStoredSnapshot(workspaceId) : null);
  }, [workspaceId]);

  // Keep the selection valid whenever the snapshot list loads or changes.
  useEffect(() => {
    if (snapshots.length === 0) return;
    setSelectedId((current) => {
      if (current && snapshots.some((snapshot) => snapshot.id === current)) return current;
      const stored = readStoredSnapshot(workspaceId);
      if (stored && snapshots.some((snapshot) => snapshot.id === stored)) return stored;
      return snapshots[0].id;
    });
  }, [snapshots, workspaceId]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const selectSnapshot = useCallback(
    (id: string) => {
      setSelectedId(id);
      if (!workspaceId) return;
      try {
        window.localStorage.setItem(snapshotStorageKey(workspaceId), id);
      } catch {
        // Ignore storage failures; selection still works for this session.
      }
    },
    [workspaceId],
  );

  const selectedSnapshot = useMemo(
    () => snapshots.find((snapshot) => snapshot.id === selectedId) ?? null,
    [snapshots, selectedId],
  );

  // Shared with pages through the query cache — powers the Findings badge and warms Overview.
  const analysisQuery = useQuery({
    queryKey: ['analysis', selectedSnapshot?.id],
    queryFn: () => api.getAnalysis(selectedSnapshot!.id),
    enabled: !!selectedSnapshot,
  });
  const criticalCount = analysisQuery.data?.summary.criticalFindings ?? 0;

  const shell = useMemo<ShellContextValue>(
    () => ({
      workspace: workspace!,
      snapshots,
      snapshotsLoading: snapshotsQuery.isLoading,
      snapshotsError: snapshotsQuery.isError ? errorMessage(snapshotsQuery.error) : null,
      refetchSnapshots: () => {
        void snapshotsQuery.refetch();
      },
      selectedSnapshot,
      selectedSnapshotId: selectedSnapshot?.id ?? null,
      selectSnapshot,
    }),
    [workspace, snapshots, snapshotsQuery, selectedSnapshot, selectSnapshot],
  );

  const primaryNav: NavItem[] = [
    { to: '/app', label: 'Overview', index: '01', end: true },
    { to: '/app/graph', label: 'Graph explorer', index: '02' },
    { to: '/app/findings', label: 'Findings', index: '03', badge: criticalCount },
    { to: '/app/drift', label: 'Snapshot drift', index: '04' },
  ];
  const dataNav: NavItem[] = [{ to: '/app/snapshots', label: 'Snapshots', index: '05' }];

  const pageTitle = PAGE_TITLES.find((entry) => entry.match(location.pathname))?.title ?? 'Console';

  if (!workspace) {
    return (
      <div className="flex min-h-screen items-center justify-center px-6">
        <div className="panel max-w-md p-8 text-center">
          <LogoMark className="mx-auto h-10 w-10" />
          <h1 className="mt-4 text-lg font-semibold tracking-[-0.02em] text-ink-950">No workspace available</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-500">
            Your account is not attached to a workspace yet. Sign out and create a new account to get started.
          </p>
          <button
            type="button"
            onClick={() => logout()}
            className="mt-5 inline-flex h-9 items-center gap-2 rounded border border-line bg-paper px-4 text-sm font-medium text-ink-900 transition-colors hover:border-line-strong hover:bg-raised"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const sidebarContent = (onNavigate?: () => void) => (
    <>
      <div className="flex h-16 items-center justify-between border-b border-line px-4">
        <NavLink to="/app" onClick={onNavigate} className="rounded">
          <Logo />
        </NavLink>
        <button
          type="button"
          className="rounded p-2 text-ink-500 transition-colors hover:bg-mist hover:text-ink-950 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        >
          <span aria-hidden="true" className="block text-base leading-none">
            ×
          </span>
        </button>
      </div>

      <div className="border-b border-line px-4 py-4">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-ink-400">Workspace</div>
        {workspaces.length > 1 ? (
          <select
            aria-label="Switch workspace"
            value={activeWorkspaceId ?? ''}
            onChange={(event) => setActiveWorkspace(event.target.value)}
            className="mt-2 w-full cursor-pointer rounded border border-line bg-paper px-2 py-1.5 text-[12.5px] font-medium text-ink-900 outline-none transition-colors hover:border-line-strong focus:border-accent-600 focus-visible:ring-2 focus-visible:ring-accent-600/30"
          >
            {workspaces.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        ) : (
          <div className="mt-1.5 truncate text-[13px] font-medium text-ink-950" title={workspace.name}>
            {workspace.name}
          </div>
        )}
        <div className="mt-3 flex items-center justify-between gap-2">
          <span
            className={cn(
              'border px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase tracking-[0.1em]',
              ROLE_BADGE[workspace.role] ?? ROLE_BADGE.VIEWER,
            )}
          >
            {workspace.role}
          </span>
          <span className="font-mono text-[10px] text-ink-400">
            {snapshots.length} {snapshots.length === 1 ? 'snapshot' : 'snapshots'}
          </span>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-4 pb-4 pt-5" aria-label="Primary">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.2em] text-ink-400">Monitor</div>
        <div className="mt-2 border-t border-line">
          {primaryNav.map((item) => (
            <NavEntry key={item.to} item={item} onNavigate={onNavigate} />
          ))}
        </div>
        <div className="mt-6 font-mono text-[9.5px] uppercase tracking-[0.2em] text-ink-400">Data</div>
        <div className="mt-2 border-t border-line">
          {dataNav.map((item) => (
            <NavEntry key={item.to} item={item} onNavigate={onNavigate} />
          ))}
        </div>
      </nav>

      <div className="border-t border-line px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center border border-ink-950 bg-ink-950 font-mono text-[10px] font-medium text-paper">
            {initials(user?.displayName || user?.email || 'You')}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12.5px] font-medium text-ink-900">{user?.displayName}</div>
            <div className="truncate font-mono text-[10px] text-ink-400">{user?.email}</div>
          </div>
          <button
            type="button"
            onClick={() => {
              logout();
              navigate('/');
            }}
            className="rounded px-2 py-1.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-500 transition-colors hover:bg-mist hover:text-ink-950"
            title="Sign out"
            aria-label="Sign out"
          >
            Out
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen w-full bg-canvas">
      {/* Mobile sidebar */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-40 bg-ink-950/35 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      ) : null}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[272px] flex-col border-r border-line bg-paper transition-transform duration-200 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:shrink-0 lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {sidebarContent(() => setMobileOpen(false))}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-line bg-paper px-4 sm:px-6 lg:px-7">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded border border-line bg-mist px-2.5 py-1.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-700 transition-colors hover:border-line-strong hover:text-ink-950 lg:hidden"
              aria-label="Open navigation"
            >
              Menu
            </button>
            <LogoMark className="h-6 w-6 sm:hidden" />
            <div className="hidden min-w-0 items-center gap-2 sm:flex">
              <span className="truncate text-[13px] font-medium text-ink-900">{pageTitle}</span>
              <span className="text-ink-300" aria-hidden="true">
                /
              </span>
              <span className="truncate text-xs text-ink-400">{workspace.name}</span>
            </div>
          </div>

          <div className="flex min-w-0 items-center gap-2">
            {snapshots.length > 0 ? (
              <div className="relative flex min-w-0 items-center">
                <select
                  aria-label="Active snapshot"
                  value={selectedSnapshot?.id ?? ''}
                  onChange={(event) => selectSnapshot(event.target.value)}
                  className="h-9 w-full max-w-[190px] cursor-pointer appearance-none truncate rounded border border-line bg-paper pl-3 pr-8 font-mono text-[11px] text-ink-900 outline-none transition-colors hover:border-line-strong focus:border-accent-600 focus-visible:ring-2 focus-visible:ring-accent-600/30 sm:max-w-[330px]"
                  title={selectedSnapshot ? `${selectedSnapshot.label} · ${timeAgo(selectedSnapshot.createdAt)}` : undefined}
                >
                  {snapshots.map((snapshot) => (
                    <option key={snapshot.id} value={snapshot.id}>
                      {snapshot.label} · {snapshot.totalNodes}n / {snapshot.totalEdges}e
                    </option>
                  ))}
                </select>
                <svg
                  viewBox="0 0 12 12"
                  className="pointer-events-none absolute right-2.5 h-3 w-3 text-ink-400"
                  fill="none"
                  aria-hidden="true"
                >
                  <path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
            ) : (
              <span className="hidden text-xs text-ink-400 sm:inline">No snapshots yet</span>
            )}
            <Link
              to="/app/snapshots#upload"
              className="inline-flex h-9 shrink-0 items-center justify-center rounded border border-line bg-paper px-3 font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-700 transition-colors hover:border-line-strong hover:bg-mist hover:text-ink-950"
              title="Upload a snapshot"
              aria-label="Upload a snapshot"
            >
              + Upload
            </Link>
          </div>
        </header>

        <main className="flex-1 px-4 py-5 sm:px-6 lg:px-7 lg:py-6">
          <div className="mx-auto w-full max-w-[1560px]">
            <Outlet context={shell} />
          </div>
        </main>
      </div>
    </div>
  );
}
