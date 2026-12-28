import { useEffect, useMemo, useState } from 'react';
import {
  FINDING_TYPE_META,
  FINDING_TYPE_ORDER,
  SEVERITY_META,
  SEVERITY_ORDER,
} from '../../lib/presentation';
import type { Finding, FindingType, Severity } from '../../lib/types';
import { cn, pluralize } from '../../lib/utils';
import { FindingListItem } from '../FindingListItem';
import { EmptyState, inputClass } from '../ui';

type SeverityFilter = 'ALL' | Severity;
type TypeFilter = 'ALL' | FindingType;

interface GraphFindingsPanelProps {
  snapshotId: string;
  findings: Finding[];
  simulated: boolean;
  loadingSimulation: boolean;
  selectedKey: string | null;
  onSelect: (finding: Finding) => void;
  onResetSimulation: () => void;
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

  // Reset filters when the snapshot changes; the panel remains mounted while tabs switch.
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

  const hasActiveFilters = severityFilter !== 'ALL' || typeFilter !== 'ALL' || search.trim().length > 0;

  const clearFilters = () => {
    setSearch('');
    setSeverityFilter('ALL');
    setTypeFilter('ALL');
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-2.5 border-b border-line px-3 py-3">
        {simulated ? (
          <div className="flex items-center justify-between gap-2 border border-accent-600 bg-accent-50 px-2.5 py-1.5 text-[11px] text-accent-900">
            <span className="font-medium">Simulated graph</span>
            <button
              type="button"
              onClick={onResetSimulation}
              className="rounded-sm px-1 font-mono text-[10px] uppercase tracking-[0.06em] font-medium text-accent-800 underline decoration-accent-600/40 underline-offset-2 transition-colors hover:decoration-accent-800"
            >
              Reset
            </button>
          </div>
        ) : null}

        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search findings…"
              aria-label="Search findings"
              className={cn(inputClass, 'h-9 py-0 pr-8 text-[12px]')}
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm px-1 font-mono text-[10px] uppercase text-ink-400 transition-colors hover:text-ink-800"
                aria-label="Clear search"
              >
                ×
              </button>
            ) : null}
          </div>
          <select
            aria-label="Filter by finding type"
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value as TypeFilter)}
            className="h-9 w-[112px] shrink-0 cursor-pointer rounded border border-line bg-paper px-2 text-[11.5px] text-ink-800 outline-none transition-colors hover:border-line-strong focus:border-accent-600 focus-visible:ring-2 focus-visible:ring-accent-600/30"
          >
            <option value="ALL">All types · {findings.length}</option>
            {FINDING_TYPE_ORDER.map((type) => (
              <option key={type} value={type}>
                {FINDING_TYPE_META[type].shortLabel} · {typeCounts[type]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by severity">
          <button
            type="button"
            aria-pressed={severityFilter === 'ALL'}
            onClick={() => setSeverityFilter('ALL')}
            className={cn(
              'inline-flex items-center gap-1 rounded-sm border px-2 py-1 text-[10.5px] font-medium transition-colors',
              severityFilter === 'ALL'
                ? 'border-ink-950 bg-ink-950 text-paper'
                : 'border-transparent text-ink-500 hover:bg-mist hover:text-ink-800',
            )}
          >
            All
            <span className="font-mono text-[9.5px] opacity-70">{findings.length}</span>
          </button>
          {SEVERITY_ORDER.map((severity) => {
            const active = severityFilter === severity;
            return (
              <button
                key={severity}
                type="button"
                aria-pressed={active}
                onClick={() => setSeverityFilter(severity)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-sm border px-2 py-1 text-[10.5px] font-medium transition-colors',
                  active
                    ? 'border-ink-950 bg-ink-950 text-paper'
                    : 'border-transparent text-ink-500 hover:bg-mist hover:text-ink-800',
                )}
              >
                <span
                  className="h-1.5 w-1.5 rounded-[1px]"
                  style={{ backgroundColor: SEVERITY_META[severity].color }}
                  aria-hidden="true"
                />
                {SEVERITY_META[severity].label}
                <span className="font-mono text-[9.5px] opacity-70">{severityCounts[severity]}</span>
              </button>
            );
          })}
          <span className="ml-auto hidden font-mono text-[10px] text-ink-400 min-[380px]:inline">
            {pluralize(filtered.length, 'finding')}
          </span>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
        {loadingSimulation && filtered.length > 0 ? (
          <div className="mb-2 border-l-2 border-accent-600 bg-accent-50 px-2.5 py-1.5 text-[11px] text-ink-700">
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
            className="border-0 bg-transparent py-10"
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No findings match"
            description="Try a different severity, finding type or search term."
            className="border-0 bg-transparent py-10"
          >
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex h-8 items-center rounded border border-line bg-paper px-3 text-xs font-medium text-ink-900 transition-colors hover:border-line-strong hover:bg-raised"
            >
              Clear filters
            </button>
          </EmptyState>
        ) : (
          <>
            <div className="space-y-1">
              {filtered.map((finding) => (
                <FindingListItem
                  key={finding.key}
                  finding={finding}
                  density="compact"
                  active={selectedKey === finding.key}
                  onClick={() => onSelect(finding)}
                />
              ))}
            </div>
            {hasActiveFilters ? (
              <div className="mt-3 flex items-center justify-between gap-2 px-1 pb-1 text-[11px] text-ink-400">
                <span>
                  Showing {filtered.length} of {findings.length}
                </span>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1 font-medium text-accent-700 underline decoration-accent-600/30 underline-offset-2 transition-colors hover:decoration-accent-700"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <p className="mt-3 px-1 pb-1 text-center text-[11px] text-ink-400">
                Select a finding to trace its proof on the graph.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
