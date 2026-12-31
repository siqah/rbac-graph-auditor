import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronDown,
  Database,
  FileCheck2,
  GitCompareArrows,
  LayoutDashboard,
  LogOut,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  ScrollText,
  Search,
  ShieldAlert,
  Upload,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ROLE_META, canWrite } from '../lib/permissions';
import { NODE_TYPE_META, SEVERITY_META } from '../lib/presentation';
import { useShellData } from '../lib/shell';
import type { Finding, GraphNode } from '../lib/types';
import { cn, initials, timeAgo } from '../lib/utils';
import { Logo, LogoMark } from './Logo';
import { Kbd } from './ui';

const RAIL_STORAGE_KEY = 'rbac.rail.collapsed.v1';

const PAGE_TITLES: Array<{ match: (pathname: string) => boolean; title: string }> = [
  { match: (p) => p === '/app' || p === '/app/', title: 'Access overview' },
  { match: (p) => p.startsWith('/app/graph'), title: 'Graph explorer' },
  { match: (p) => p.startsWith('/app/findings'), title: 'Findings' },
  { match: (p) => p.startsWith('/app/drift'), title: 'Snapshot drift' },
  { match: (p) => p.startsWith('/app/snapshots'), title: 'Snapshots' },
  { match: (p) => p.startsWith('/app/connectors'), title: 'Connectors' },
  { match: (p) => p.startsWith('/app/evidence'), title: 'Evidence pack' },
  { match: (p) => p.startsWith('/app/audit'), title: 'Audit log' },
  { match: (p) => p.startsWith('/app/team'), title: 'Team' },
];

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  badge?: number;
}

function NavEntry({
  item,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          'group relative flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[12.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/70',
          collapsed && 'justify-center px-0',
          isActive
            ? 'bg-mist text-ink-950'
            : 'text-ink-500 hover:bg-mist/60 hover:text-ink-900',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            className={cn(
              'h-4 w-4 shrink-0 transition-colors',
              isActive ? 'text-ink-950' : 'text-ink-400 group-hover:text-ink-600',
            )}
            aria-hidden="true"
          />
          <span className={cn('min-w-0 flex-1 truncate', collapsed && 'sr-only')}>
            {item.label}
          </span>
          {typeof item.badge === 'number' && item.badge > 0 ? (
            <span
              className={cn(
                'shrink-0 rounded border px-1 py-0.5 font-mono text-[9px] font-semibold leading-none',
                isActive
                  ? 'border-critical/40 bg-critical/10 text-critical'
                  : 'border-line bg-raised text-ink-500',
                collapsed && 'absolute right-1 top-1 px-0.5 text-[8px]',
              )}
              aria-hidden="true"
            >
              {item.badge}
            </span>
          ) : null}
        </>
      )}
    </NavLink>
  );
}

const isMacPlatform = () =>
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || '');

type SearchEntry =
  | { kind: 'node'; id: string; node: GraphNode }
  | { kind: 'finding'; id: string; finding: Finding };

function GlobalSearchDialog({
  open,
  onClose,
  snapshotId,
  analysisFindings,
  analysisLoading,
}: {
  open: boolean;
  onClose: () => void;
  snapshotId: string | undefined;
  analysisFindings: Finding[] | undefined;
  analysisLoading: boolean;
}) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const graphQuery = useQuery({
    queryKey: ['graph', snapshotId],
    queryFn: () => api.getGraph(snapshotId!),
    enabled: open && !!snapshotId,
  });

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  const results = useMemo<SearchEntry[]>(() => {
    const needle = query.trim().toLowerCase();
    const nodes = graphQuery.data?.nodes ?? [];
    const findings = analysisFindings ?? [];
    const nodeEntries: SearchEntry[] = nodes.map((node) => ({
      kind: 'node',
      id: node.externalId,
      node,
    }));
    const findingEntries: SearchEntry[] = findings.map((finding) => ({
      kind: 'finding',
      id: finding.key,
      finding,
    }));

    if (!needle) {
      // Surface the riskiest findings first while the query is empty.
      return findingEntries
        .slice()
        .sort((a, b) => {
          if (a.kind !== 'finding' || b.kind !== 'finding') return 0;
          const rank = ['CRITICAL', 'HIGH', 'MEDIUM'];
          return rank.indexOf(a.finding.severity) - rank.indexOf(b.finding.severity);
        })
        .slice(0, 6);
    }

    const matchedNodes = nodeEntries
      .filter((entry) => entry.kind === 'node')
      .filter((entry) =>
        entry.kind === 'node'
          ? `${entry.node.externalId} ${entry.node.label} ${entry.node.nodeType}`
              .toLowerCase()
              .includes(needle)
          : false,
      )
      .slice(0, 8);

    const matchedFindings = findingEntries
      .filter((entry) => entry.kind === 'finding')
      .filter((entry) =>
        entry.kind === 'finding'
          ? `${entry.finding.title} ${entry.finding.description} ${entry.finding.sourceExternalId} ${entry.finding.targetExternalId ?? ''} ${entry.finding.findingType} ${entry.finding.severity}`
              .toLowerCase()
              .includes(needle)
          : false,
      )
      .slice(0, 8);

    return [...matchedFindings, ...matchedNodes];
  }, [query, graphQuery.data, analysisFindings]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, results.length]);

  const jumpTo = useCallback(
    (entry: SearchEntry) => {
      const params = new URLSearchParams();
      if (entry.kind === 'node') params.set('node', entry.id);
      else params.set('finding', entry.id);
      navigate({ pathname: '/app/graph', search: `?${params.toString()}` });
      onClose();
    },
    [navigate, onClose],
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((index) => (results.length ? (index + 1) % results.length : 0));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((index) =>
          results.length ? (index - 1 + results.length) % results.length : 0,
        );
      } else if (event.key === 'Enter') {
        const entry = results[activeIndex];
        if (entry) {
          event.preventDefault();
          jumpTo(entry);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, results, activeIndex, jumpTo, onClose]);

  if (!open) return null;

  const loading = !!snapshotId && (graphQuery.isLoading || analysisLoading);
  const hasQuery = query.trim().length > 0;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center bg-black/65 px-4 pt-[12vh] backdrop-blur-[2px] animate-fade-in print:hidden"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      data-testid="global-search"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global search"
        className="w-full max-w-[580px] overflow-hidden rounded-lg border border-line-strong bg-paper shadow-2xl shadow-black/50"
      >
        <div className="flex items-center gap-2.5 border-b border-line px-3.5">
          <Search className="h-4 w-4 shrink-0 text-ink-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Jump to a node or finding…"
            aria-label="Search nodes and findings"
            className="h-11 min-w-0 flex-1 bg-transparent text-[13.5px] text-ink-950 placeholder:text-ink-400 outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="rounded p-1 text-ink-500 transition-colors hover:bg-mist hover:text-ink-950"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[52vh] min-h-[120px] overflow-y-auto p-1.5">
          {!snapshotId ? (
            <div className="px-4 py-10 text-center">
              <p className="text-[13px] font-medium text-ink-800">No active snapshot</p>
              <p className="mt-1 text-[12px] text-ink-500">
                Import a snapshot to search identities, groups, roles and findings.
              </p>
            </div>
          ) : loading ? (
            <div className="space-y-1.5 p-2" role="status" aria-label="Loading search index">
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="flex items-center gap-3 rounded-md px-2 py-2">
                  <div className="skeleton h-6 w-6 rounded" />
                  <div className="flex-1 space-y-1.5">
                    <div className="skeleton h-3 w-2/5 rounded" />
                    <div className="skeleton h-2.5 w-1/4 rounded opacity-70" />
                  </div>
                </div>
              ))}
            </div>
          ) : results.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-[13px] font-medium text-ink-800">
                {hasQuery ? `No nodes or findings match “${query.trim()}”` : 'Nothing to search yet'}
              </p>
              <p className="mt-1 text-[12px] text-ink-500">
                Try an external ID such as <span className="font-mono text-ink-600">user:</span>, a role
                name, or a finding title.
              </p>
            </div>
          ) : (
            <>
              {!hasQuery ? (
                <div className="px-2.5 pb-1 pt-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-400">
                  Priority findings
                </div>
              ) : null}
              {results.map((entry, index) => {
                const active = index === activeIndex;
                if (entry.kind === 'finding') {
                  const severity = SEVERITY_META[entry.finding.severity];
                  return (
                    <button
                      key={`finding-${entry.id}`}
                      type="button"
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => jumpTo(entry)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors',
                        active ? 'bg-mist' : 'hover:bg-mist/60',
                      )}
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: severity.color }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium text-ink-900">
                          {entry.finding.title}
                        </span>
                        <span className="mt-0.5 block truncate font-mono text-[10px] text-ink-500">
                          {entry.finding.findingType.replace('_', ' ')} ·{' '}
                          {entry.finding.sourceExternalId} → {entry.finding.targetExternalId ?? '—'}
                        </span>
                      </span>
                      <span className="shrink-0 rounded border border-line bg-raised px-1.5 py-0.5 font-mono text-[8.5px] font-semibold uppercase tracking-[0.1em] text-ink-500">
                        {severity.label}
                      </span>
                    </button>
                  );
                }
                const meta = NODE_TYPE_META[entry.node.nodeType];
                return (
                  <button
                    key={`node-${entry.id}`}
                    type="button"
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => jumpTo(entry)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors',
                      active ? 'bg-mist' : 'hover:bg-mist/60',
                    )}
                  >
                    <span
                      className="flex h-6 w-8 shrink-0 items-center justify-center rounded border border-line bg-raised font-mono text-[8.5px] font-semibold tracking-[0.06em]"
                      style={{ color: meta.color }}
                    >
                      {meta.code}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-ink-900">
                        {entry.node.label}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[10px] text-ink-500">
                        {entry.node.externalId}
                      </span>
                    </span>
                    <span className="shrink-0 rounded border border-line bg-raised px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.08em] text-ink-500">
                      {meta.label}
                    </span>
                  </button>
                );
              })}
            </>
          )}
        </div>

        <div className="flex items-center gap-3 border-t border-line bg-canvas/60 px-3.5 py-2 font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-500">
          <span className="inline-flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> navigate
          </span>
          <span className="inline-flex items-center gap-1">
            <Kbd>↵</Kbd> jump
          </span>
          <span className="ml-auto inline-flex items-center gap-1">
            <Kbd>esc</Kbd> close
          </span>
        </div>
      </div>
    </div>
  );
}

export function AppShell() {
  const { user, workspaces, activeWorkspaceId, setActiveWorkspace, logout } = useAuth();
  const { workspace, snapshots, selectedSnapshot, selectSnapshot } = useShellData();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(RAIL_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(RAIL_STORAGE_KEY, collapsed ? '1' : '0');
    } catch {
      // Storage can be unavailable; keep the in-memory state.
    }
  }, [collapsed]);

  useEffect(() => {
    setMobileOpen(false);
    setSearchOpen(false);
  }, [location.pathname]);

  // Share the analysis query cache with page views; disabled when there is no snapshot.
  const analysisQuery = useQuery({
    queryKey: ['analysis', selectedSnapshot?.id],
    queryFn: () => api.getAnalysis(selectedSnapshot!.id),
    enabled: !!selectedSnapshot,
  });
  const criticalCount = analysisQuery.data?.summary.criticalFindings ?? 0;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const primaryNav: NavItem[] = [
    { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/app/graph', label: 'Graph explorer', icon: Network },
    { to: '/app/findings', label: 'Findings', icon: ShieldAlert, badge: criticalCount },
    { to: '/app/drift', label: 'Snapshot drift', icon: GitCompareArrows },
  ];
  const dataNav: NavItem[] = [
    { to: '/app/snapshots', label: 'Snapshots', icon: Database },
    { to: '/app/connectors', label: 'Connectors', icon: Plug },
  ];
  const governanceNav: NavItem[] = [
    { to: '/app/evidence', label: 'Evidence pack', icon: FileCheck2 },
    { to: '/app/audit', label: 'Audit log', icon: ScrollText },
    { to: '/app/team', label: 'Team', icon: Users },
  ];

  const pageTitle = PAGE_TITLES.find((entry) => entry.match(location.pathname))?.title ?? 'Console';
  const isGraphRoute = location.pathname.startsWith('/app/graph');
  const shortcutLabel = isMacPlatform() ? '⌘K' : 'Ctrl K';

  if (!workspace) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-6">
        <div className="panel max-w-md p-8 text-center">
          <LogoMark className="mx-auto h-10 w-10" />
          <h1 className="mt-4 text-lg font-semibold tracking-[-0.02em] text-ink-950">No workspace available</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-500">
            Your account is not attached to a workspace yet. Sign out and create a new account to get started.
          </p>
          <button
            type="button"
            onClick={() => {
              void logout();
            }}
            className="mt-5 inline-flex h-9 items-center gap-2 rounded-md border border-line-strong bg-raised px-4 text-sm font-medium text-ink-900 transition-colors hover:border-ink-500 hover:bg-mist"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const canWriteWorkspace = canWrite(workspace.role);
  const roleMeta = ROLE_META[workspace.role] ?? ROLE_META.VIEWER;

  const navGroups: Array<{ label: string; items: NavItem[] }> = [
    { label: 'Monitor', items: primaryNav },
    { label: 'Data', items: dataNav },
    { label: 'Governance', items: governanceNav },
  ];

  return (
    <div className="flex h-screen w-full overflow-hidden bg-canvas print:block print:h-auto print:overflow-visible">
      {/* Mobile navigation backdrop */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden print:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[224px] flex-col border-r border-line bg-paper transition-[width,transform] duration-150 ease-out lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:shrink-0 lg:translate-x-0 print:hidden',
          collapsed && 'lg:w-[60px]',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
        data-collapsed={collapsed ? 'true' : 'false'}
      >
        <div
          className={cn(
            'flex h-11 shrink-0 items-center gap-2 border-b border-line px-2.5',
            collapsed && 'lg:justify-center lg:px-1',
          )}
        >
          <NavLink
            to="/app"
            onClick={() => setMobileOpen(false)}
            className="min-w-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500"
            aria-label="RBAC Graph Auditor"
          >
            {collapsed ? <LogoMark /> : <Logo />}
          </NavLink>
          <button
            type="button"
            className="ml-auto hidden shrink-0 rounded p-1.5 text-ink-500 transition-colors hover:bg-mist hover:text-ink-950 lg:inline-flex"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="ml-auto rounded p-1.5 text-ink-500 transition-colors hover:bg-mist hover:text-ink-950 lg:hidden"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {collapsed ? (
          <div className="hidden items-center justify-center py-2 lg:flex">
            <button
              type="button"
              className="rounded p-1.5 text-ink-500 transition-colors hover:bg-mist hover:text-ink-950"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        <nav className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 py-3" aria-label="Primary">
          {navGroups.map((group, groupIndex) => (
            <div key={group.label} className={cn(groupIndex > 0 && 'mt-4')}>
              <div
                className={cn(
                  'px-2.5 pb-1.5 font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-ink-400',
                  collapsed && 'lg:hidden',
                )}
              >
                {group.label}
              </div>
              {collapsed ? (
                <div className="mx-auto mb-2 hidden h-px w-5 bg-line lg:block" aria-hidden="true" />
              ) : null}
              <div className="space-y-0.5">
                {group.items.map((item) => (
                  <NavEntry
                    key={item.to}
                    item={item}
                    collapsed={collapsed}
                    onNavigate={() => setMobileOpen(false)}
                  />
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-line p-2">
          <div className={cn('flex items-center gap-2', collapsed && 'lg:flex-col lg:gap-1.5')}>
            <div
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line-strong bg-raised font-mono text-[9.5px] font-semibold text-ink-800"
              title={user?.displayName ?? undefined}
            >
              {initials(user?.displayName || user?.email || 'You')}
            </div>
            <div className={cn('min-w-0 flex-1', collapsed && 'lg:hidden')}>
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[12px] font-medium text-ink-900">{user?.displayName}</span>
                <span
                  className={cn(
                    'shrink-0 rounded border px-1 py-0.5 font-mono text-[8px] font-semibold uppercase leading-none tracking-[0.08em]',
                    roleMeta.badgeClass,
                  )}
                  title={roleMeta.description}
                >
                  {workspace.role}
                </span>
              </div>
              <div className="mt-0.5 truncate font-mono text-[9.5px] text-ink-400">{user?.email}</div>
            </div>
            <button
              type="button"
              onClick={() => {
                void logout().then(() => navigate('/'));
              }}
              className={cn(
                'rounded p-1.5 text-ink-500 transition-colors hover:bg-mist hover:text-ink-950',
                collapsed && 'lg:mt-0.5',
              )}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-11 shrink-0 items-center justify-between gap-2 border-b border-line bg-paper px-2.5 sm:px-3 print:hidden">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded p-1.5 text-ink-500 transition-colors hover:bg-mist hover:text-ink-950 lg:hidden"
              aria-label="Open navigation"
            >
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="hidden truncate text-[12.5px] font-medium text-ink-900 sm:inline">
              {pageTitle}
            </span>
            <span className="hidden text-ink-300 sm:inline" aria-hidden="true">
              /
            </span>
            {workspaces.length > 1 ? (
              <div className="relative flex min-w-0 items-center">
                <select
                  aria-label="Switch workspace"
                  value={activeWorkspaceId ?? ''}
                  onChange={(event) => setActiveWorkspace(event.target.value)}
                  className="h-7 max-w-[170px] cursor-pointer appearance-none truncate rounded-md border border-transparent bg-transparent pl-1.5 pr-6 text-[12px] font-medium text-ink-700 outline-none transition-colors hover:border-line hover:bg-raised hover:text-ink-950 focus:border-line-strong"
                >
                  {workspaces.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2 h-3 w-3 text-ink-500"
                  aria-hidden="true"
                />
              </div>
            ) : (
              <span className="truncate text-[12px] text-ink-500" title={workspace.name}>
                {workspace.name}
              </span>
            )}
          </div>

          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            {snapshots.length > 0 ? (
              <div className="relative flex min-w-0 shrink items-center">
                <select
                  aria-label="Active snapshot"
                  value={selectedSnapshot?.id ?? ''}
                  onChange={(event) => selectSnapshot(event.target.value)}
                  className="h-7 w-full max-w-[148px] cursor-pointer appearance-none truncate rounded-md border border-line bg-raised pl-2 pr-6 font-mono text-[10.5px] text-ink-800 outline-none transition-colors hover:border-line-strong focus:border-accent-500 focus-visible:ring-2 focus-visible:ring-accent-500/25 sm:max-w-[340px] sm:pr-7 lg:max-w-[380px]"
                  title={
                    selectedSnapshot
                      ? `${selectedSnapshot.label} · ${snapshotOptionLabel(selectedSnapshot)} · ${timeAgo(selectedSnapshot.createdAt)}`
                      : undefined
                  }
                >
                  {snapshots.map((snapshot) => (
                    <option key={snapshot.id} value={snapshot.id}>
                      {snapshot.label} · {snapshot.totalNodes} nodes · {snapshot.totalEdges} edges
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2 h-3 w-3 text-ink-500"
                  aria-hidden="true"
                />
              </div>
            ) : (
              <span className="hidden text-[11.5px] text-ink-500 sm:inline">No snapshots yet</span>
            )}

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search nodes and findings"
              aria-keyshortcuts="Control+K Meta+K"
              className="inline-flex h-7 items-center gap-2 rounded-md border border-line bg-canvas px-2 text-[11.5px] text-ink-400 transition-colors hover:border-line-strong hover:text-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/50 sm:w-[168px] lg:w-[200px]"
              title={`Search nodes and findings (${shortcutLabel})`}
            >
              <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden flex-1 truncate text-left sm:inline">Search graph…</span>
              <span className="hidden shrink-0 sm:inline">
                <Kbd>{shortcutLabel}</Kbd>
              </span>
            </button>

            {canWriteWorkspace ? (
              <Link
                to="/app/snapshots#upload"
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-accent-600 bg-accent-600 px-2.5 text-[11.5px] font-semibold text-canvas transition-colors hover:border-accent-700 hover:bg-accent-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
                title="Upload a snapshot"
                aria-label="Upload a snapshot"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Import Snapshot</span>
              </Link>
            ) : null}
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-hidden print:overflow-visible">
          {isGraphRoute ? (
            <div className="h-full min-h-0 print:h-auto">
              <Outlet />
            </div>
          ) : (
            <div className="h-full overflow-y-auto px-4 py-4 sm:px-5 lg:px-6 print:h-auto print:overflow-visible print:p-0">
              <div className="mx-auto w-full max-w-[1560px] print:max-w-none">
                <Outlet />
              </div>
            </div>
          )}
        </main>
      </div>

      <GlobalSearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        snapshotId={selectedSnapshot?.id}
        analysisFindings={analysisQuery.data?.findings}
        analysisLoading={analysisQuery.isLoading}
      />
    </div>
  );
}

function snapshotOptionLabel(snapshot: { totalNodes: number; totalEdges: number }): string {
  return `${snapshot.totalNodes} nodes · ${snapshot.totalEdges} edges`;
}
