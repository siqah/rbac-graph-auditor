import { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Search, X } from 'lucide-react';
import {
  FINDING_TYPE_META,
  FINDING_TYPE_ORDER,
  SEVERITY_META,
  SEVERITY_ORDER,
} from '../../lib/presentation';
import type { Finding, FindingType, Severity } from '../../lib/types';
import { cn, pluralize } from '../../lib/utils';
import { EmptyState, inputClass } from '../ui';

type SeverityFilter = 'ALL' | Severity;
type TypeFilter = 'ALL' | FindingType;

const TYPE_FILTER_LABEL: Record<TypeFilter, string> = {
  ALL: 'All',
  ESCALATION_PATH: 'Escalation Paths',
  CYCLE: 'Cycles',
  SHADOW_ADMIN: 'Shadow Admins',
};

interface GraphFindingsPanelProps {
  snapshotId: string;
  findings: Finding[];
  simulated: boolean;
  loadingSimulation: boolean;
  selectedKey: string | null;
  onSelect: (finding: Finding) => void;
  onResetSimulation: () => void;
}

function hopBadge(finding: Finding): string {
  if (finding.findingType === 'ESCALATION_PATH') {
    return `${finding.path.edges.length} ${finding.path.edges.length === 1 ? 'hop' : 'hops'}`;
  }
  if (finding.findingType === 'CYCLE') {
    return `${finding.path.edges.length} edges`;
  }
  return `${Math.max(0, finding.path.nodes.length - 1)} crit`;
}

function endpointPair(finding: Finding): { source: string; target: string } {
  if (finding.findingType === 'CYCLE') {
    const first = finding.sourceExternalId || finding.path.nodes[0]?.externalId || '—';
    const lastNode = finding.path.nodes[finding.path.nodes.length - 1];
    return { source: first, target: lastNode?.externalId ?? first };
  }
  if (finding.findingType === 'SHADOW_ADMIN') {
    const last = finding.path.nodes[finding.path.nodes.length - 1];
    return {
      source: finding.sourceExternalId || finding.path.nodes[0]?.externalId || '—',
      target: finding.targetExternalId ?? last?.externalId ?? 'critical resources',
    };
  }
  return {
    source: finding.sourceExternalId || finding.path.nodes[0]?.externalId || '—',
    target: finding.targetExternalId ?? '—',
  };
}

function DockFindingRow({
  finding,
  active,
  onSelect,
}: {
  finding: Finding;
  active: boolean;
  onSelect: () => void;
}) {
  const severity = SEVERITY_META[finding.severity] ?? SEVERITY_META.MEDIUM;
  const typeMeta = FINDING_TYPE_META[finding.findingType];
  const endpoints = endpointPair(finding);

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      data-testid="finding-row"
      data-finding-key={finding.key}
      className={cn(
        'group relative w-full rounded-md border px-2.5 py-2 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/60',
        active
          ? 'border-line-strong bg-raised'
          : 'border-transparent hover:border-line hover:bg-raised/60',
      )}
    >
      <span
        className={cn(
          'absolute inset-y-1.5 left-0 w-[2px] rounded-full transition-opacity',
          active ? 'opacity-100' : 'opacity-0 group-hover:opacity-60',
        )}
        style={{ backgroundColor: severity.color }}
        aria-hidden="true"
      />
      <div className="flex items-center gap-1.5">
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: severity.color }}
          aria-hidden="true"
        />
        <span
          className={cn(
            'font-mono text-[9px] font-semibold uppercase tracking-[0.1em]',
            severity.textClass,
          )}
        >
          {severity.label}
        </span>
        <span className="truncate font-mono text-[9px] uppercase tracking-[0.06em] text-ink-400">
          {typeMeta?.shortLabel ?? finding.findingType}
        </span>
        <span className="ml-auto shrink-0 rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[8.5px] font-medium leading-none text-ink-500">
          {hopBadge(finding)}
        </span>
      </div>
      <div className="mt-1.5 line-clamp-2 text-[12px] font-medium leading-snug tracking-[-0.005em] text-ink-900">
        {finding.title}
      </div>
      <div className="mt-1.5 flex min-w-0 items-center gap-1 font-mono text-[9.5px] leading-none text-ink-500">
        <span className="truncate">{endpoints.source}</span>
        <span className="shrink-0 text-ink-300" aria-hidden="true">
          →
        </span>
        <span className="truncate">{endpoints.target}</span>
      </div>
    </button>
  );
}

export function GraphFindingsPanel({
  snapshotId,
  findings,
  simulated,
  loadingSimulation,
  selectedKey,
  onSelect,
  onResetSimulation,
}: GraphFindingsPanelProps) {
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('ALL');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');

  // Reset filters when the snapshot changes.
  useEffect(() => {
    setSearch('');
    setSeverityFilter('ALL');
    setTypeFilter('ALL');
  }, [snapshotId]);

  const severityCounts = useMemo(() => {
    const counts: Record<Severity, number> = { CRITICAL: 0, HIGH: 0, MEDIUM: 0 };
    for (const finding of findings) counts[finding.severity] += 1;
    return counts;
  }, [findings]);

  const typeCounts = useMemo(() => {
    const counts: Record<FindingType, number> = { ESCALATION_PATH: 0, CYCLE: 0, SHADOW_ADMIN: 0 };
    for (const finding of findings) counts[finding.findingType] += 1;
    return counts;
  }, [findings]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return findings.filter((finding) => {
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
  }, [findings, severityFilter, typeFilter, search]);

  const hasActiveFilters =
    severityFilter !== 'ALL' || typeFilter !== 'ALL' || search.trim().length > 0;

  const clearFilters = () => {
    setSearch('');
    setSeverityFilter('ALL');
    setTypeFilter('ALL');
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 space-y-2.5 border-b border-line px-3 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-500">
              Findings
            </h2>
            <span className="font-mono text-[10px] text-ink-400">{findings.length}</span>
          </div>
          {simulated ? (
            <span className="inline-flex items-center gap-1.5 rounded border border-high/35 bg-high/10 px-1.5 py-0.5 font-mono text-[8.5px] font-semibold uppercase tracking-[0.08em] text-high">
              Simulated
              <button
                type="button"
                onClick={onResetSimulation}
                className="inline-flex items-center rounded-sm text-high underline decoration-high/40 underline-offset-2 transition-colors hover:decoration-high"
              >
                Reset
              </button>
            </span>
          ) : null}
        </div>

        <div
          className="flex flex-wrap gap-1"
          role="group"
          aria-label="Filter by finding type"
        >
          {(['ALL', ...FINDING_TYPE_ORDER] as TypeFilter[]).map((type) => {
            const active = typeFilter === type;
            const count = type === 'ALL' ? findings.length : typeCounts[type];
            return (
              <button
                key={type}
                type="button"
                aria-pressed={active}
                onClick={() => setTypeFilter(type)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-medium transition-colors duration-150',
                  active
                    ? 'border-line-strong bg-mist text-ink-950'
                    : 'border-line bg-raised/40 text-ink-500 hover:border-line-strong hover:text-ink-800',
                )}
              >
                {TYPE_FILTER_LABEL[type]}
                <span className="font-mono text-[9px] opacity-65">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search findings…"
              aria-label="Search findings"
              className={cn(inputClass, 'h-7 py-0 pl-8 pr-7 text-[11.5px]')}
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-400 transition-colors hover:text-ink-900"
                aria-label="Clear search"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <select
            aria-label="Filter by severity"
            value={severityFilter}
            onChange={(event) => setSeverityFilter(event.target.value as SeverityFilter)}
            className="h-7 w-[92px] shrink-0 cursor-pointer rounded-md border border-line bg-raised px-1.5 font-mono text-[9.5px] uppercase tracking-[0.04em] text-ink-600 outline-none transition-colors hover:border-line-strong focus:border-accent-500"
          >
            <option value="ALL">All sev</option>
            {SEVERITY_ORDER.map((severity) => (
              <option key={severity} value={severity}>
                {SEVERITY_META[severity].label} · {severityCounts[severity]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {loadingSimulation && filtered.length > 0 ? (
          <div className="mb-2 flex items-center gap-2 rounded-md border border-high/30 bg-high/10 px-2.5 py-1.5 text-[10.5px] text-high">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-high" aria-hidden="true" />
            Re-running analyzer on the modified graph…
          </div>
        ) : null}

        {findings.length === 0 ? (
          <EmptyState
            title={simulated ? 'The simulated graph is clean' : 'No findings in this snapshot'}
            description={
              simulated
                ? 'With the selected edges removed, the analyzer finds no escalation paths, circular inheritance or shadow admins.'
                : 'No escalation paths to sensitive targets, circular inheritance or shadow admins were found.'
            }
            className="border-0 bg-transparent px-4 py-10"
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No findings match"
            description="Try a different severity, finding type or search term."
            className="border-0 bg-transparent px-4 py-10"
          >
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line-strong bg-raised px-3 text-xs font-medium text-ink-800 transition-colors hover:bg-mist hover:text-ink-950"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Clear filters
            </button>
          </EmptyState>
        ) : (
          <>
            <div className="space-y-0.5" data-testid="findings-list">
              {filtered.map((finding) => (
                <DockFindingRow
                  key={finding.key}
                  finding={finding}
                  active={selectedKey === finding.key}
                  onSelect={() => onSelect(finding)}
                />
              ))}
            </div>
            {hasActiveFilters ? (
              <div className="mt-2.5 flex items-center justify-between gap-2 px-1.5 pb-1 text-[10.5px] text-ink-400">
                <span>
                  Showing {filtered.length} of {findings.length}
                </span>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="font-medium text-ink-600 underline decoration-line-strong underline-offset-2 transition-colors hover:text-ink-950"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <p className="mt-2.5 px-1.5 text-center text-[10.5px] text-ink-400">
                Select a finding to trace its proof on the graph.
              </p>
            )}
          </>
        )}
      </div>

      <div className="shrink-0 border-t border-line px-3 py-2 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-400">
        {pluralize(filtered.length, 'finding')} shown
      </div>
    </div>
  );
}
