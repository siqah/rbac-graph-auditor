import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Download,
  Network,
  Search,
  X,
  type LucideIcon,
} from 'lucide-react';
import { FindingDetail } from '../components/FindingDetail';
import { FindingListItem } from '../components/FindingListItem';
import { NoSnapshots } from '../components/NoSnapshots';
import {
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  TextInput,
  buttonClass,
} from '../components/ui';
import { api } from '../lib/api';
import {
  FINDING_TYPE_META,
  FINDING_TYPE_ORDER,
  SEVERITY_META,
  SEVERITY_ORDER,
} from '../lib/presentation';
import { useShell } from '../lib/shell';
import type { Finding, FindingType, Severity } from '../lib/types';
import {
  cn,
  downloadTextFile,
  errorMessage,
  pluralize,
} from '../lib/utils';

type SeverityFilter = Severity | 'ALL';
type TypeFilter = FindingType | 'ALL';

function isSeverity(value: string | null): value is Severity {
  return value === 'CRITICAL' || value === 'HIGH' || value === 'MEDIUM';
}

function isFindingType(value: string | null): value is FindingType {
  return value === 'ESCALATION_PATH' || value === 'CYCLE' || value === 'SHADOW_ADMIN';
}

export function FindingsPage() {
  const { selectedSnapshot, snapshotsLoading, snapshotsError, refetchSnapshots } = useShell();
  const [searchParams, setSearchParams] = useSearchParams();
  const detailRef = useRef<HTMLElement | null>(null);

  const severityParam = searchParams.get('severity');
  const typeParam = searchParams.get('type');
  const qParam = searchParams.get('q') ?? '';
  const findingParam = searchParams.get('finding');

  const severityFilter: SeverityFilter = isSeverity(severityParam) ? severityParam : 'ALL';
  const typeFilter: TypeFilter = isFindingType(typeParam) ? typeParam : 'ALL';
  const [searchText, setSearchText] = useState(qParam);

  const analysisQuery = useQuery({
    queryKey: ['analysis', selectedSnapshot?.id],
    queryFn: () => api.getAnalysis(selectedSnapshot!.id),
    enabled: !!selectedSnapshot,
  });

  const findings = analysisQuery.data?.findings;

  const updateParams = (updates: Record<string, string | null>) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const [key, value] of Object.entries(updates)) {
          if (value === null || value === '') {
            next.delete(key);
          } else {
            next.set(key, value);
          }
        }
        return next;
      },
      { replace: true },
    );
  };

  // Keep the URL shareable — debounce the free-text query into ?q=.
  useEffect(() => {
    const handle = window.setTimeout(() => {
      if ((searchParams.get('q') ?? '') !== searchText.trim()) {
        updateParams({ q: searchText.trim() || null });
      }
    }, 250);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  // Sync the input if the URL changes from elsewhere (e.g. browser back).
  useEffect(() => {
    setSearchText((current) => (current.trim() === qParam ? current : qParam));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qParam]);

  const severityCounts = useMemo(() => {
    const counts: Record<Severity, number> = { CRITICAL: 0, HIGH: 0, MEDIUM: 0 };
    for (const finding of findings ?? []) counts[finding.severity] += 1;
    return counts;
  }, [findings]);

  const typeCounts = useMemo(() => {
    const counts: Record<FindingType, number> = { ESCALATION_PATH: 0, CYCLE: 0, SHADOW_ADMIN: 0 };
    for (const finding of findings ?? []) counts[finding.findingType] += 1;
    return counts;
  }, [findings]);

  const filtered = useMemo(() => {
    const list = findings ?? [];
    const query = searchText.trim().toLowerCase();
    return list.filter((finding) => {
      if (severityFilter !== 'ALL' && finding.severity !== severityFilter) return false;
      if (typeFilter !== 'ALL' && finding.findingType !== typeFilter) return false;
      if (!query) return true;
      const haystacks = [
        finding.title,
        finding.description,
        finding.sourceExternalId,
        finding.targetExternalId ?? '',
        finding.key,
        ...finding.path.nodes.flatMap((node) => [node.label, node.externalId]),
      ];
      return haystacks.some((value) => value.toLowerCase().includes(query));
    });
  }, [findings, severityFilter, typeFilter, searchText]);

  const selected: Finding | null = useMemo(() => {
    if (!findings) return null;
    if (findingParam) {
      const match = findings.find((item) => item.key === findingParam || item.id === findingParam);
      if (match) return match;
    }
    return filtered[0] ?? null;
  }, [findings, filtered, findingParam]);

  const handleSelect = (finding: Finding) => {
    updateParams({ finding: finding.key });
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) {
      window.setTimeout(() => {
        detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 40);
    }
  };

  const clearFilters = () => {
    setSearchText('');
    updateParams({ severity: null, type: null, q: null });
  };

  const activeFilterCount =
    (severityFilter !== 'ALL' ? 1 : 0) + (typeFilter !== 'ALL' ? 1 : 0) + (searchText.trim() ? 1 : 0);

  const exportFiltered = () => {
    if (!filtered.length) return;
    const slug = (selectedSnapshot?.label ?? 'snapshot').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    downloadTextFile(`findings-${slug}.json`, JSON.stringify(filtered, null, 2), 'application/json');
  };

  if (snapshotsLoading && !selectedSnapshot) {
    return (
      <div className="space-y-5">
        <PageHeader eyebrow="Findings" title="Findings" description="Loading your workspace…" />
        <LoadingBlock label="Loading snapshots…" />
      </div>
    );
  }

  if (snapshotsError && !selectedSnapshot) {
    return (
      <div className="space-y-5">
        <PageHeader eyebrow="Findings" title="Findings" />
        <ErrorBlock message={snapshotsError} onRetry={refetchSnapshots} />
      </div>
    );
  }

  if (!selectedSnapshot) {
    return <NoSnapshots />;
  }

  if (analysisQuery.isLoading) {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="Findings"
          title="Finding explorer"
          description={`Loading findings for ${selectedSnapshot.label}…`}
        />
        <LoadingBlock label="Running the analyzer…" />
      </div>
    );
  }

  if (analysisQuery.isError || !analysisQuery.data) {
    return (
      <div className="space-y-5">
        <PageHeader eyebrow="Findings" title="Finding explorer" description={selectedSnapshot.label} />
        <ErrorBlock message={errorMessage(analysisQuery.error)} onRetry={() => void analysisQuery.refetch()} />
      </div>
    );
  }

  const { summary } = analysisQuery.data;
  const total = summary.totalFindings;

  const severityButtons: Array<{ value: SeverityFilter; label: string; count: number; color?: string }> = [
    { value: 'ALL', label: 'All', count: total },
    ...SEVERITY_ORDER.map((severity) => ({
      value: severity as SeverityFilter,
      label: SEVERITY_META[severity].label,
      count: severityCounts[severity],
      color: SEVERITY_META[severity].color,
    })),
  ];

  const typeButtons: Array<{ value: TypeFilter; label: string; count: number; icon?: LucideIcon }> = [
    { value: 'ALL', label: 'All types', count: total },
    ...FINDING_TYPE_ORDER.map((type) => ({
      value: type as TypeFilter,
      label: FINDING_TYPE_META[type].label,
      count: typeCounts[type],
      icon: FINDING_TYPE_META[type].icon,
    })),
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`Findings · ${selectedSnapshot.label}`}
        title="Finding explorer"
        description={
          <>
            Every proof the analyzer produced — shortest escalation paths, circular inheritance and shadow admins.
            Pick a finding to inspect its exact chain of edges, then highlight it on the live graph.
          </>
        }
        actions={
          <>
            <button
              type="button"
              onClick={exportFiltered}
              disabled={filtered.length === 0}
              className={buttonClass('secondary', 'sm')}
              title="Download the filtered findings as JSON"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export filtered
            </button>
            <Link
              to={selected ? `/app/graph?finding=${encodeURIComponent(selected.key)}` : '/app/graph'}
              className={buttonClass('primary', 'sm')}
            >
              <Network className="h-3.5 w-3.5" aria-hidden="true" />
              Open in graph explorer
            </Link>
          </>
        }
      />

      <div className="panel p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by severity">
            {severityButtons.map((button) => {
              const active = severityFilter === button.value;
              return (
                <button
                  key={button.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateParams({ severity: button.value === 'ALL' ? null : button.value })}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition',
                    active
                      ? 'border-accent-400/40 bg-accent-400/10 text-white'
                      : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:border-white/15 hover:text-slate-200',
                  )}
                >
                  {button.color ? (
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: button.color }}
                      aria-hidden="true"
                    />
                  ) : null}
                  {button.label}
                  <span className={cn('font-mono text-[10.5px]', active ? 'text-accent-200' : 'text-slate-500')}>
                    {button.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full xl:w-72">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <TextInput
              type="search"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Search identities, roles, resources…"
              aria-label="Search findings"
              className="h-10 py-0 pl-9 pr-9 text-[12.5px]"
            />
            {searchText ? (
              <button
                type="button"
                onClick={() => setSearchText('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 transition hover:text-slate-200"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/[0.05] pt-3">
          {typeButtons.map((button) => {
            const active = typeFilter === button.value;
            const Icon = button.icon;
            return (
              <button
                key={button.value}
                type="button"
                aria-pressed={active}
                onClick={() => updateParams({ type: button.value === 'ALL' ? null : button.value })}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition',
                  active
                    ? 'border-white/20 bg-white/[0.08] text-white'
                    : 'border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200',
                )}
              >
                {Icon ? <Icon className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                {button.label}
                <span className={cn('font-mono text-[10.5px]', active ? 'text-slate-300' : 'text-slate-600')}>
                  {button.count}
                </span>
              </button>
            );
          })}
          <span className="ml-auto text-[11.5px] text-slate-500">
            {pluralize(filtered.length, 'finding')}
            {activeFilterCount > 0 ? ` match ${pluralize(activeFilterCount, 'filter')}` : ' in this snapshot'}
          </span>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(320px,390px)_minmax(0,1fr)] xl:grid-cols-[minmax(360px,420px)_minmax(0,1fr)]">
        <section className="panel flex min-w-0 flex-col overflow-hidden" aria-label="Findings list">
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
            <span className="text-[12.5px] font-medium text-slate-200">
              Showing {filtered.length} of {total}
            </span>
            {activeFilterCount > 0 ? (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium text-accent-300 transition hover:text-accent-200"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                Clear filters
              </button>
            ) : (
              <span className="font-mono text-[10.5px] uppercase tracking-wider text-slate-600">
                severity → type → hops
              </span>
            )}
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={Search}
              title="No findings match these filters"
              description="Try a different severity, finding type or search term."
              className="border-0 bg-transparent py-10 shadow-none"
            >
              <button type="button" onClick={clearFilters} className={buttonClass('secondary', 'sm')}>
                Clear all filters
              </button>
            </EmptyState>
          ) : (
            <div className="max-h-[540px] space-y-1.5 overflow-y-auto p-3 lg:max-h-[calc(100vh-21.5rem)] lg:min-h-[360px]">
              {filtered.map((finding) => (
                <FindingListItem
                  key={finding.key}
                  finding={finding}
                  density="compact"
                  active={selected?.key === finding.key}
                  onClick={() => handleSelect(finding)}
                />
              ))}
            </div>
          )}
        </section>

        <section
          ref={detailRef}
          className="panel min-w-0 scroll-mt-24 p-5 sm:p-6 lg:sticky lg:top-[84px] lg:max-h-[calc(100vh-6.75rem)] lg:overflow-y-auto"
          aria-label="Finding detail"
        >
          {selected ? (
            <FindingDetail
              finding={selected}
              actions={
                <Link
                  to={`/app/graph?finding=${encodeURIComponent(selected.key)}`}
                  className={buttonClass('primary', 'sm')}
                >
                  <Network className="h-3.5 w-3.5" aria-hidden="true" />
                  Highlight in graph
                </Link>
              }
            />
          ) : (
            <EmptyState
              icon={Search}
              title="Select a finding"
              description="Pick a finding from the list to inspect the proof path behind it."
              className="border-0 bg-transparent py-12 shadow-none"
            />
          )}
        </section>
      </div>
    </div>
  );
}
