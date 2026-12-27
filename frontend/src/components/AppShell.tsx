import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Database,
  GitCompareArrows,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Network,
  Plus,
  ShieldAlert,
  X,
  type LucideIcon,
} from 'lucide-react';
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
  OWNER: 'border-accent-400/30 bg-accent-400/10 text-accent-200',
  ADMIN: 'border-violet-400/30 bg-violet-500/10 text-violet-200',
  ANALYST: 'border-sky-400/30 bg-sky-500/10 text-sky-200',
  VIEWER: 'border-slate-400/25 bg-slate-500/10 text-slate-300',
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
  icon: LucideIcon;
  end?: boolean;
  badge?: number;
  badgeTone?: 'rose' | 'amber';
}

function NavEntry({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group flex items-center gap-2.5 rounded-xl border px-3 py-2 text-[13.5px] font-medium transition duration-150',
          isActive
            ? 'border-accent-400/20 bg-accent-400/[0.09] text-white'
            : 'border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-100',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            className={cn(
              'h-[17px] w-[17px] shrink-0 transition',
              isActive ? 'text-accent-300' : 'text-slate-500 group-hover:text-slate-300',
            )}
            aria-hidden="true"
          />
          <span className="flex-1 truncate">{item.label}</span>
          {typeof item.badge === 'number' && item.badge > 0 ? (
            <span
              className={cn(
                'rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none',
                item.badgeTone === 'amber'
                  ? 'border-amber-400/25 bg-amber-500/10 text-amber-200'
                  : 'border-rose-400/25 bg-rose-500/10 text-rose-200',
              )}
            >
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
    { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/app/graph', label: 'Graph explorer', icon: Network },
    { to: '/app/findings', label: 'Findings', icon: ShieldAlert, badge: criticalCount, badgeTone: 'rose' },
    { to: '/app/drift', label: 'Snapshot drift', icon: GitCompareArrows },
  ];
  const dataNav: NavItem[] = [{ to: '/app/snapshots', label: 'Snapshots', icon: Database }];

  const pageTitle = PAGE_TITLES.find((entry) => entry.match(location.pathname))?.title ?? 'Console';

  if (!workspace) {
    return (
      <div className="flex min-h-screen items-center justify-center px-6">
        <div className="panel max-w-md p-8 text-center">
          <LogoMark className="mx-auto h-10 w-10" />
          <h1 className="mt-4 text-lg font-semibold text-white">No workspace available</h1>
          <p className="mt-2 text-sm text-slate-400">
            Your account is not attached to a workspace yet. Sign out and create a new account to get started.
          </p>
          <button
            type="button"
            onClick={() => logout()}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 text-sm font-medium text-slate-100 hover:bg-white/[0.08]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const sidebarContent = (onNavigate?: () => void) => (
    <>
      <div className="flex h-16 items-center justify-between px-4">
        <NavLink to="/app" onClick={onNavigate} className="rounded-xl">
          <Logo />
        </NavLink>
        <button
          type="button"
          className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.06] hover:text-white lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="px-3 pt-1">
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3">
          <div className="flex items-center gap-2 font-mono text-[9.5px] uppercase tracking-[0.18em] text-slate-500">
            <Building2 className="h-3 w-3" aria-hidden="true" />
            Workspace
          </div>
          {workspaces.length > 1 ? (
            <select
              aria-label="Switch workspace"
              value={activeWorkspaceId ?? ''}
              onChange={(event) => setActiveWorkspace(event.target.value)}
              className="mt-1.5 w-full cursor-pointer rounded-lg border border-white/10 bg-ink-900/80 px-2 py-1.5 text-[12.5px] font-medium text-slate-100 outline-none focus:border-accent-400/50"
            >
              {workspaces.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="mt-1 truncate text-[13px] font-medium text-slate-100" title={workspace.name}>
              {workspace.name}
            </div>
          )}
          <div className="mt-2 flex items-center justify-between gap-2">
            <span
              className={cn(
                'rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-wider',
                ROLE_BADGE[workspace.role] ?? ROLE_BADGE.VIEWER,
              )}
            >
              {workspace.role}
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              {snapshots.length} {snapshots.length === 1 ? 'snapshot' : 'snapshots'}
            </span>
          </div>
        </div>
      </div>

      <nav className="mt-5 flex-1 space-y-5 overflow-y-auto px-3 pb-4" aria-label="Primary">
        <div>
          <div className="px-3 pb-1.5 font-mono text-[9.5px] uppercase tracking-[0.2em] text-slate-600">
            Monitor
          </div>
          <div className="space-y-1">
            {primaryNav.map((item) => (
              <NavEntry key={item.to} item={item} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
        <div>
          <div className="px-3 pb-1.5 font-mono text-[9.5px] uppercase tracking-[0.2em] text-slate-600">
            Data
          </div>
          <div className="space-y-1">
            {dataNav.map((item) => (
              <NavEntry key={item.to} item={item} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      </nav>

      <div className="border-t border-white/[0.06] p-3">
        <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.025] p-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent-400/80 to-violet-500/80 text-[11px] font-semibold text-ink-950">
            {initials(user?.displayName || user?.email || 'You')}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12.5px] font-medium text-slate-100">{user?.displayName}</div>
            <div className="truncate text-[11px] text-slate-500">{user?.email}</div>
          </div>
          <button
            type="button"
            onClick={() => {
              logout();
              navigate('/');
            }}
            className="rounded-lg p-2 text-slate-500 transition hover:bg-white/[0.06] hover:text-rose-300"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen w-full">
      {/* Mobile sidebar */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      ) : null}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[272px] flex-col border-r border-white/[0.06] bg-ink-950/[0.97] backdrop-blur-xl transition-transform duration-200 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:shrink-0 lg:translate-x-0 lg:bg-ink-950/50',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {sidebarContent(() => setMobileOpen(false))}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-white/[0.06] bg-ink-950/80 px-4 backdrop-blur-xl sm:px-6 lg:px-7">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-white/10 bg-white/[0.03] p-2 text-slate-300 hover:bg-white/[0.07] hover:text-white lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <LogoMark className="h-7 w-7 sm:hidden" />
            <div className="hidden min-w-0 items-center gap-2 sm:flex">
              <span className="truncate text-sm font-medium text-slate-100">{pageTitle}</span>
              <span className="text-slate-700" aria-hidden="true">
                /
              </span>
              <span className="truncate text-xs text-slate-500">{workspace.name}</span>
            </div>
          </div>

          <div className="flex min-w-0 items-center gap-2">
            {snapshots.length > 0 ? (
              <div className="relative flex min-w-0 items-center">
                <Layers
                  className="pointer-events-none absolute left-3 hidden h-3.5 w-3.5 text-accent-300/80 sm:block"
                  aria-hidden="true"
                />
                <select
                  aria-label="Active snapshot"
                  value={selectedSnapshot?.id ?? ''}
                  onChange={(event) => selectSnapshot(event.target.value)}
                  className="h-9 w-full max-w-[190px] cursor-pointer appearance-none truncate rounded-xl border border-white/10 bg-ink-900/80 pl-3 pr-8 text-[12.5px] font-medium text-slate-100 outline-none transition hover:border-white/20 focus:border-accent-400/60 sm:max-w-[330px] sm:pl-8"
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
                  className="pointer-events-none absolute right-2.5 h-3 w-3 text-slate-500"
                  fill="none"
                  aria-hidden="true"
                >
                  <path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
            ) : (
              <span className="hidden text-xs text-slate-500 sm:inline">No snapshots yet</span>
            )}
            <Link
              to="/app/snapshots#upload"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-slate-300 transition hover:border-accent-400/30 hover:bg-accent-400/10 hover:text-accent-200"
              title="Upload a snapshot"
              aria-label="Upload a snapshot"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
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
