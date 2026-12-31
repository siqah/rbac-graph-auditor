import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FindingListItem } from '../components/FindingListItem';
import { NoSnapshots } from '../components/NoSnapshots';
import { SeverityDonut, SeverityLegendRow } from '../components/SeverityDonut';
import {
  Button,
  EmptyState,
  ErrorBlock,
  PageHeader,
  SourceBadge,
  buttonClass,
  sourceLabel,
} from '../components/ui';
import { api } from '../lib/api';
import {
  NODE_TYPE_META,
  NODE_TYPE_ORDER,
  SENSITIVITY_META,
  SEVERITY_META,
  countNodeTypes,
} from '../lib/presentation';
import { useShell } from '../lib/shell';
import type { AnalysisResponse, BlastRadiusEntry, Sensitivity, Severity } from '../lib/types';
import {
  clampPercent,
  cn,
  errorMessage,
  pluralize,
  timeAgo,
} from '../lib/utils';

const BLAST_PREVIEW_COUNT = 8;
const PRIORITY_PREVIEW_COUNT = 6;

function StatCell({
  label,
  value,
  sub,
  linkTo,
  linkLabel,
  footer,
}: {
  label: string;
  value: number | string;
  sub: ReactNode;
  linkTo?: string;
  linkLabel?: string;
  footer?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col bg-paper p-5">
      <div className="font-mono text-[9.5px] font-medium uppercase tracking-[0.14em] text-ink-400">
        {label}
      </div>
      <div className="mt-2.5 text-[38px] font-semibold leading-none tracking-[-0.03em] text-ink-950">
        {value}
      </div>
      <div className="mt-3 text-[12.5px] leading-relaxed text-ink-600">{sub}</div>
      {footer}
      {linkTo && linkLabel ? (
        <Link
          to={linkTo}
          className="mt-3.5 inline-flex items-center gap-1 self-start text-[12px] font-medium text-ink-800 underline decoration-line-strong underline-offset-4 transition-colors hover:text-accent-700 hover:decoration-accent-600"
        >
          {linkLabel}
          <span aria-hidden="true">→</span>
        </Link>
      ) : null}
    </div>
  );
}

function BlastRow({
  entry,
  maxReach,
  onClick,
}: {
  entry: BlastRadiusEntry;
  maxReach: number;
  onClick: () => void;
}) {
  const segments: Array<{ key: Sensitivity; count: number; color: string }> = [
    { key: 'CRITICAL', count: entry.criticalResources, color: SENSITIVITY_META.CRITICAL.color },
    { key: 'HIGH', count: entry.highResources, color: SENSITIVITY_META.HIGH.color },
    { key: 'MEDIUM', count: entry.mediumResources, color: SENSITIVITY_META.MEDIUM.color },
    { key: 'LOW', count: entry.lowResources, color: SENSITIVITY_META.LOW.color },
  ];
  return (
    <button
      type="button"
      onClick={onClick}
      className="group grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-1 py-2.5 text-left transition-colors hover:bg-mist/50 sm:grid-cols-[auto_minmax(140px,1.25fr)_minmax(120px,1fr)_auto] sm:gap-4 sm:px-2"
      title={`Inspect ${entry.label} in the graph explorer`}
    >
      <span
        className={cn(
          'flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border font-mono text-[10.5px]',
          entry.rank <= 3
            ? 'border-ink-500 bg-mist text-ink-950'
            : 'border-line bg-canvas text-ink-500',
        )}
      >
        {entry.rank}
      </span>

      <div className="min-w-0">
        <div className="truncate text-[13px] font-medium text-ink-950">{entry.label}</div>
        <div className="truncate font-mono text-[10.5px] text-ink-400">
          {entry.externalId} · {pluralize(entry.reachableRoles, 'role')}
        </div>
      </div>

      <div className="hidden h-2 items-stretch gap-[2px] sm:flex" aria-hidden="true">
        {segments.map((segment) =>
          segment.count > 0 ? (
            <span
              key={segment.key}
              className="rounded-[1px] transition-all duration-500"
              style={{
                width: `${(segment.count / maxReach) * 100}%`,
                backgroundColor: segment.color,
              }}
              title={`${segment.count} ${segment.key.toLowerCase()}`}
            />
          ) : null,
        )}
      </div>

      <div className="flex items-center justify-end gap-2.5">
        <span
          className={cn(
            'inline-flex min-w-[54px] items-center justify-center rounded-sm border px-2 py-0.5 font-mono text-[10.5px]',
            entry.criticalResources > 0
              ? 'border-critical/40 bg-critical/10 text-critical'
              : 'border-line bg-canvas text-ink-400',
          )}
          title="Critical resources reached"
        >
          {entry.criticalResources} crit
        </span>
        <span className="w-[86px] text-right font-mono text-[11.5px] text-ink-800">
          {entry.reachableResources} <span className="text-ink-400">resources</span>
        </span>
        <span
          className="hidden text-[12px] text-ink-400 transition-colors group-hover:text-accent-700 sm:block"
          aria-hidden="true"
        >
          →
        </span>
      </div>
    </button>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <span className="sr-only">Loading access overview…</span>
      <div className="space-y-5" aria-hidden="true">
        <div className="grid gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="min-w-0 bg-paper p-5">
              <div className="skeleton h-2.5 w-24 rounded" />
              <div className="skeleton mt-3 h-8 w-16 rounded" />
              <div className="skeleton mt-4 h-3 w-4/5 rounded" />
              <div className="skeleton mt-2 h-3 w-3/5 rounded" />
              <div className="skeleton mt-4 h-3 w-28 rounded" />
            </div>
          ))}
        </div>
        <div className="grid items-start gap-5 xl:grid-cols-12">
          <div className="space-y-5 xl:col-span-7">
            <div className="panel p-5 sm:p-6">
              <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
                <div className="space-y-2">
                  <div className="skeleton h-4 w-40 rounded" />
                  <div className="skeleton h-3 w-64 rounded" />
                </div>
                <div className="skeleton h-7 w-24 rounded-md" />
              </div>
              <div className="mt-3 divide-y divide-line">
                {[0, 1, 2, 3, 4].map((index) => (
                  <div key={index} className="flex items-center gap-4 py-3">
                    <div className="skeleton h-6 w-6 shrink-0 rounded-sm" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="skeleton h-3.5 w-2/5 rounded" />
                      <div className="skeleton h-2.5 w-1/3 rounded" />
                    </div>
                    <div className="skeleton hidden h-2 w-32 rounded sm:block" />
                    <div className="skeleton h-4 w-16 rounded" />
                  </div>
                ))}
              </div>
            </div>
            <div className="panel space-y-3 p-5 sm:p-6">
              <div className="skeleton h-4 w-36 rounded" />
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="rounded border border-line p-3">
                  <div className="skeleton h-2.5 w-28 rounded" />
                  <div className="skeleton mt-2 h-3.5 w-3/4 rounded" />
                  <div className="skeleton mt-2 h-2.5 w-1/2 rounded" />
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-5 xl:col-span-5">
            <div className="panel p-5 sm:p-6">
              <div className="skeleton h-4 w-36 rounded" />
              <div className="mt-5 flex items-center gap-6">
                <div className="skeleton h-[148px] w-[148px] shrink-0 rounded-full" />
                <div className="flex-1 space-y-3">
                  {[0, 1, 2].map((index) => (
                    <div key={index} className="skeleton h-2.5 w-full rounded" />
                  ))}
                </div>
              </div>
            </div>
            <div className="panel p-5 sm:p-6">
              <div className="skeleton h-4 w-40 rounded" />
              <div className="mt-4 space-y-3">
                {[0, 1, 2, 3].map((index) => (
                  <div key={index} className="skeleton h-3 w-full rounded" />
                ))}
              </div>
            </div>
            <div className="panel p-5 sm:p-6">
              <div className="skeleton h-2.5 w-28 rounded" />
              <div className="skeleton mt-3 h-5 w-3/4 rounded" />
              <div className="skeleton mt-3 h-3 w-full rounded" />
              <div className="skeleton mt-2 h-3 w-4/5 rounded" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function PriorityFindings({ analysis }: { analysis: AnalysisResponse }) {
  const navigate = useNavigate();
  const findings = analysis.findings.slice(0, PRIORITY_PREVIEW_COUNT);
  return (
    <section className="panel p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink-950">Priority findings</h2>
          <p className="mt-1 max-w-lg text-[12.5px] leading-relaxed text-ink-500">
            Highest-severity proofs first. Select one to light up its exact path in the graph explorer.
          </p>
        </div>
        <Link
          to="/app/findings"
          className="inline-flex shrink-0 items-center gap-1.5 rounded border border-line bg-paper px-2.5 py-1.5 text-[12px] font-medium text-ink-800 transition-colors hover:border-line-strong hover:bg-mist hover:text-ink-950"
        >
          View all {analysis.summary.totalFindings}
          <span aria-hidden="true">→</span>
        </Link>
      </div>

      {findings.length === 0 ? (
        <EmptyState
          title="No findings in this snapshot"
          description="The analyzer found no escalation paths to sensitive roles or resources, no circular inheritance and no shadow admins. That is a clean bill of health for this graph."
          className="mt-4 border-0 bg-transparent py-8"
        />
      ) : (
        <div className="mt-4 grid gap-1.5">
          {findings.map((finding) => (
            <FindingListItem
              key={finding.id}
              finding={finding}
              onClick={() => navigate(`/app/graph?finding=${encodeURIComponent(finding.key)}`)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function FindingsBreakdown({ analysis }: { analysis: AnalysisResponse }) {
  const { summary } = analysis;
  const { criticalFindings, highFindings, mediumFindings, totalFindings } = summary;
  const typeCounts = [
    {
      key: 'ESCALATION_PATH',
      code: 'ESC',
      label: 'Escalation paths',
      value: summary.escalationPaths,
      to: '/app/findings?type=ESCALATION_PATH',
    },
    {
      key: 'CYCLE',
      code: 'CYC',
      label: 'Circular inheritance',
      value: summary.cycles,
      to: '/app/findings?type=CYCLE',
    },
    {
      key: 'SHADOW_ADMIN',
      code: 'SHD',
      label: 'Shadow admins',
      value: summary.shadowAdmins,
      to: '/app/findings?type=SHADOW_ADMIN',
    },
  ];
  return (
    <section className="panel p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink-950">Findings by severity</h2>
          <p className="mt-1 text-[12.5px] text-ink-400">
            {pluralize(totalFindings, 'finding')} across {pluralize(summary.userCount, 'identity', 'identities')}
          </p>
        </div>
      </div>
      <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
        <SeverityDonut critical={criticalFindings} high={highFindings} medium={mediumFindings} />
        <div className="w-full min-w-0 flex-1 space-y-3">
          {(['CRITICAL', 'HIGH', 'MEDIUM'] as Severity[]).map((severity) => (
            <SeverityLegendRow
              key={severity}
              severity={severity}
              count={
                severity === 'CRITICAL'
                  ? criticalFindings
                  : severity === 'HIGH'
                    ? highFindings
                    : mediumFindings
              }
              total={totalFindings}
            />
          ))}
        </div>
      </div>
      <div className="mt-5 grid grid-cols-3 divide-x divide-line border-t border-line pt-1">
        {typeCounts.map((item) => (
          <Link
            key={item.key}
            to={item.to}
            className="group px-3 pt-3 first:pl-0 last:pr-0"
          >
            <div className="flex items-baseline justify-between gap-1">
              <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-ink-400">{item.code}</span>
              <span className="font-mono text-[20px] font-medium leading-none text-ink-950">{item.value}</span>
            </div>
            <div className="mt-1.5 text-[10.5px] leading-tight text-ink-500 underline decoration-transparent underline-offset-2 transition-colors group-hover:text-ink-950 group-hover:decoration-line-strong">
              {item.label}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

function GraphComposition({ analysis }: { analysis: AnalysisResponse }) {
  const graphQuery = useQuery({
    queryKey: ['graph', analysis.snapshot.id],
    queryFn: () => api.getGraph(analysis.snapshot.id),
  });

  const nodeCounts = useMemo(
    () => (graphQuery.data ? countNodeTypes(graphQuery.data.nodes) : null),
    [graphQuery.data],
  );
  const total = analysis.summary.totalNodes;

  return (
    <section className="panel p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink-950">Graph composition</h2>
          <p className="mt-1 text-[12.5px] text-ink-400">
            {pluralize(analysis.summary.totalNodes, 'node')} · {pluralize(analysis.summary.totalEdges, 'edge')}
          </p>
        </div>
        <Link
          to="/app/graph"
          className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-ink-500 underline decoration-transparent underline-offset-2 transition-colors hover:text-accent-700 hover:decoration-accent-600/40"
        >
          Explore
          <span aria-hidden="true">→</span>
        </Link>
      </div>

      {nodeCounts ? (
        <>
          <div className="mt-4 flex h-2.5 items-stretch gap-[2px]" aria-hidden="true">
            {NODE_TYPE_ORDER.map((type) =>
              nodeCounts[type] > 0 ? (
                <span
                  key={type}
                  className="rounded-[1px]"
                  style={{
                    width: `${(nodeCounts[type] / Math.max(1, total)) * 100}%`,
                    backgroundColor: NODE_TYPE_META[type].color,
                  }}
                />
              ) : null,
            )}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-3">
            {NODE_TYPE_ORDER.map((type) => (
              <div key={type} className="flex items-center justify-between gap-2 border-b border-line/60 pb-1.5 text-[12px]">
                <span className="inline-flex items-center gap-2 text-ink-500">
                  <span
                    className="h-2 w-2 rounded-[1px]"
                    style={{ backgroundColor: NODE_TYPE_META[type].color }}
                    aria-hidden="true"
                  />
                  {NODE_TYPE_META[type].plural}
                </span>
                <span className="font-mono text-[11.5px] text-ink-900">{nodeCounts[type]}</span>
              </div>
            ))}
          </div>
        </>
      ) : graphQuery.isError ? (
        <p className="mt-4 text-[12.5px] text-ink-400">Graph composition is unavailable right now.</p>
      ) : (
        <div className="mt-4 space-y-2.5" role="status" aria-live="polite">
          <span className="sr-only">Loading node composition…</span>
          <div className="skeleton h-2.5 w-full rounded" aria-hidden="true" />
          <div
            className="grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-3"
            aria-hidden="true"
          >
            {NODE_TYPE_ORDER.map((type) => (
              <div
                key={type}
                className="flex items-center justify-between gap-2 border-b border-line/60 pb-1.5"
              >
                <div className="skeleton h-3 w-20 rounded" />
                <div className="skeleton h-3 w-6 rounded" />
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function WhatIfCard({ hasFindings }: { hasFindings: boolean }) {
  return (
    <section className="panel p-5 sm:p-6">
      <div className="eyebrow">What-if simulation</div>
      <h2 className="mt-2 text-[18px] font-semibold leading-snug tracking-[-0.02em] text-ink-950">
        Cut one edge. Watch the blast radius collapse.
      </h2>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-500">
        Select any edge in the graph explorer and remove it in memory. The full analyzer re-runs instantly —
        resolved paths, introduced findings and per-identity blast-radius deltas, with nothing persisted.
      </p>
      <ol className="mt-4 border-t border-line">
        {[
          'Open the graph explorer and click any edge',
          'Choose “Remove edge in what-if”',
          'Review resolved findings and reachability deltas',
        ].map((step, index) => (
          <li key={step} className="flex items-start gap-3 border-b border-line py-2.5 text-[12.5px] text-ink-700">
            <span className="font-mono text-[10px] leading-5 text-ink-400">0{index + 1}</span>
            {step}
          </li>
        ))}
      </ol>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Link to="/app/graph" className={buttonClass('primary', 'md')}>
          Open what-if explorer
        </Link>
        {hasFindings ? (
          <span className="text-[11.5px] text-ink-400">Try removing a GRANTS edge into a break-glass policy.</span>
        ) : null}
      </div>
    </section>
  );
}

export function OverviewPage() {
  const navigate = useNavigate();
  const {
    selectedSnapshot,
    snapshots,
    snapshotsLoading,
    snapshotsError,
    refetchSnapshots,
  } = useShell();

  const analysisQuery = useQuery({
    queryKey: ['analysis', selectedSnapshot?.id],
    queryFn: () => api.getAnalysis(selectedSnapshot!.id),
    enabled: !!selectedSnapshot,
  });

  const [showAllBlast, setShowAllBlast] = useState(false);

  if (snapshotsLoading && snapshots.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader eyebrow="Access overview" title="Access overview" description="Loading your workspace…" />
        <OverviewSkeleton />
      </div>
    );
  }

  if (snapshotsError && snapshots.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader eyebrow="Access overview" title="Access overview" />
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
          eyebrow={`Access overview · ${sourceLabel(selectedSnapshot.source)}`}
          title="Access overview"
          description={`Analyzing ${selectedSnapshot.label}…`}
        />
        <OverviewSkeleton />
      </div>
    );
  }

  if (analysisQuery.isError || !analysisQuery.data) {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow={`Access overview · ${sourceLabel(selectedSnapshot.source)}`}
          title="Access overview"
          description={selectedSnapshot.label}
        />
        <ErrorBlock
          message={errorMessage(analysisQuery.error)}
          onRetry={() => void analysisQuery.refetch()}
        />
      </div>
    );
  }

  const analysis = analysisQuery.data;
  const { snapshot, summary, blastRadius } = analysis;
  const maxReach = Math.max(1, ...blastRadius.map((entry) => entry.reachableResources));
  const displayedBlast = showAllBlast ? blastRadius : blastRadius.slice(0, BLAST_PREVIEW_COUNT);
  const resourceCount = summary.totalNodes > 0 ? summary.criticalResourceCount : 0;
  const criticalShare = clampPercent(summary.criticalEscalationPaths, Math.max(1, summary.escalationPaths));

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={
          <span className="inline-flex flex-wrap items-center gap-2">
            Access overview
            <span className="text-ink-400">·</span>
            <SourceBadge source={snapshot.source} />
          </span>
        }
        title="Access overview"
        description={
          <>
            <span className="font-medium text-ink-800">{snapshot.label}</span> analyzed {timeAgo(snapshot.createdAt)} —{' '}
            {summary.userCount} identities, {pluralize(summary.criticalResourceCount, 'critical resource')} and{' '}
            {pluralize(summary.totalEdges, 'edge')} in scope.
          </>
        }
        actions={
          <>
            <Link to="/app/findings" className={buttonClass('secondary', 'sm')}>
              Findings
            </Link>
            <Link to="/app/evidence" className={buttonClass('secondary', 'sm')}>
              Evidence pack
            </Link>
            {snapshots.length > 1 ? (
              <Link to="/app/drift" className={buttonClass('secondary', 'sm')}>
                View drift
              </Link>
            ) : null}
            <Link to="/app/graph" className={buttonClass('primary', 'sm')}>
              Explore graph
            </Link>
          </>
        }
      />

      <div className="grid gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-2 xl:grid-cols-4">
        <StatCell
          label="Critical escalation paths"
          value={summary.criticalEscalationPaths}
          sub={
            <>
              <span className="font-mono text-ink-800">{summary.highEscalationPaths}</span> high ·{' '}
              <span className="font-mono text-ink-800">{summary.escalationPaths}</span> total escalation paths
            </>
          }
          footer={
            <div className="mt-3">
              <div className="h-1.5 w-full overflow-hidden bg-mist">
                <div
                  className="h-full bg-critical transition-all duration-500"
                  style={{ width: `${criticalShare}%` }}
                />
              </div>
              <div className="mt-1.5 font-mono text-[10px] text-ink-400">
                {criticalShare}% of paths terminate at critical assets
              </div>
            </div>
          }
          linkTo="/app/findings?type=ESCALATION_PATH&severity=CRITICAL"
          linkLabel="Inspect critical paths"
        />

        <StatCell
          label="Circular inheritance"
          value={summary.cycles}
          sub={
            summary.cycles === 0
              ? 'No loops found by Tarjan SCC across the inheritance graph.'
              : `${pluralize(summary.cycles, 'cycle')} detected — permissions can propagate around a loop.`
          }
          linkTo="/app/findings?type=CYCLE"
          linkLabel={summary.cycles === 0 ? 'Review cycle analysis' : 'Inspect cycles'}
        />

        <StatCell
          label="Shadow admins"
          value={summary.shadowAdmins}
          sub={
            <>
              Identities reaching ≥ 60% of all critical resources — at least{' '}
              <span className="font-mono text-ink-800">
                {Math.max(2, Math.ceil(summary.criticalResourceCount * 0.6))}
              </span>{' '}
              of {summary.criticalResourceCount}.
            </>
          }
          linkTo="/app/findings?type=SHADOW_ADMIN"
          linkLabel="Inspect shadow admins"
        />

        <StatCell
          label="Critical resources"
          value={summary.criticalResourceCount}
          sub={
            <>
              Across {pluralize(summary.totalNodes, 'node')} and {pluralize(summary.totalEdges, 'edge')} in{' '}
              {snapshot.label}.
            </>
          }
          linkTo="/app/graph"
          linkLabel="Open graph explorer"
        />
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-7">
          <section className="panel p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
              <div>
                <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink-950">Blast radius ranking</h2>
                <p className="mt-1 max-w-lg text-[12.5px] leading-relaxed text-ink-500">
                  Resources each identity can reach by DFS traversal, ranked by total reach then critical exposure.
                  Select a row to inspect the identity in the graph.
                </p>
              </div>
              <div className="hidden items-center gap-3 pt-1 font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-400 sm:flex">
                {(['CRITICAL', 'HIGH', 'MEDIUM'] as const).map((key) => (
                  <span key={key} className="inline-flex items-center gap-1.5">
                    <span
                      className="h-1.5 w-1.5 rounded-[1px]"
                      style={{ backgroundColor: SEVERITY_META[key].color }}
                    />
                    {SEVERITY_META[key].label}
                  </span>
                ))}
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-1.5 w-1.5 rounded-[1px]"
                    style={{ backgroundColor: SENSITIVITY_META.LOW.color }}
                  />
                  Low
                </span>
              </div>
            </div>

            {blastRadius.length === 0 ? (
              <EmptyState
                title="No identities in this snapshot"
                description="Blast radius ranking needs at least one USER node. Add identities to your policy export and upload it again."
                className="mt-4 border-0 bg-transparent py-8"
              />
            ) : (
              <>
                <div className="mt-2 divide-y divide-line">
                  {displayedBlast.map((entry) => (
                    <BlastRow
                      key={entry.externalId}
                      entry={entry}
                      maxReach={maxReach}
                      onClick={() => navigate(`/app/graph?node=${encodeURIComponent(entry.externalId)}`)}
                    />
                  ))}
                </div>
                {blastRadius.length > BLAST_PREVIEW_COUNT ? (
                  <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
                    <span className="text-[11.5px] text-ink-400">
                      Showing {displayedBlast.length} of {blastRadius.length} identities
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowAllBlast((value) => !value)}
                    >
                      {showAllBlast ? 'Show top identities' : `Show all ${blastRadius.length}`}
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </section>

          <PriorityFindings analysis={analysis} />
        </div>

        <div className="space-y-5 xl:col-span-5">
          <FindingsBreakdown analysis={analysis} />
          <GraphComposition analysis={analysis} />
          <WhatIfCard hasFindings={summary.totalFindings > 0} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-1 text-[11.5px] text-ink-400">
        <span>
          {resourceCount > 0
            ? `${pluralize(resourceCount, 'critical asset')} require the strictest review`
            : 'No critical assets flagged in this snapshot'}
        </span>
        <span className="font-mono">snapshot {snapshot.id.slice(0, 8)} · source {snapshot.source}</span>
      </div>
    </div>
  );
}
