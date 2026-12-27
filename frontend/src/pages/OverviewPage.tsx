import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Crown,
  Database,
  FlaskConical,
  GitBranch,
  GitCompareArrows,
  Network,
  RefreshCw,
  ShieldAlert,
  type LucideIcon,
} from 'lucide-react';
import { FindingListItem } from '../components/FindingListItem';
import { NoSnapshots } from '../components/NoSnapshots';
import { SeverityDonut, SeverityLegendRow } from '../components/SeverityDonut';
import {
  Button,
  EmptyState,
  ErrorBlock,
  PageHeader,
  SourceBadge,
  Spinner,
  buttonClass,
  sourceLabel,
} from '../components/ui';
import { api } from '../lib/api';
import {
  NODE_TYPE_META,
  NODE_TYPE_ORDER,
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

function StatCard({
  label,
  value,
  icon: Icon,
  accent,
  sub,
  linkTo,
  linkLabel,
  footer,
}: {
  label: string;
  value: number | string;
  icon: LucideIcon;
  accent: string;
  sub: ReactNode;
  linkTo?: string;
  linkLabel?: string;
  footer?: ReactNode;
}) {
  return (
    <div className="panel panel-hover relative overflow-hidden p-5">
      <div
        className="pointer-events-none absolute -right-10 -top-12 h-32 w-32 rounded-full blur-2xl"
        style={{ backgroundColor: `${accent}1f` }}
        aria-hidden="true"
      />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-slate-400">
            {label}
          </div>
          <div className="mt-2.5 text-[38px] font-semibold leading-none tracking-tight text-white">
            {value}
          </div>
        </div>
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.06]"
          style={{ backgroundColor: `${accent}1a`, color: accent }}
        >
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
      </div>
      <div className="relative mt-3 text-[12.5px] leading-relaxed text-slate-400">{sub}</div>
      {footer}
      {linkTo && linkLabel ? (
        <Link
          to={linkTo}
          className="relative mt-3.5 inline-flex items-center gap-1 text-[12px] font-medium text-slate-300 transition hover:text-accent-200"
        >
          {linkLabel}
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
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
    { key: 'CRITICAL', count: entry.criticalResources, color: SEVERITY_META.CRITICAL.color },
    { key: 'HIGH', count: entry.highResources, color: SEVERITY_META.HIGH.color },
    { key: 'MEDIUM', count: entry.mediumResources, color: SEVERITY_META.MEDIUM.color },
    { key: 'LOW', count: entry.lowResources, color: '#64748b' },
  ];
  return (
    <button
      type="button"
      onClick={onClick}
      className="group grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-white/[0.035] sm:grid-cols-[auto_minmax(140px,1.25fr)_minmax(120px,1fr)_auto] sm:gap-4"
      title={`Inspect ${entry.label} in the graph explorer`}
    >
      <span
        className={cn(
          'flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border font-mono text-[10.5px]',
          entry.rank <= 3
            ? 'border-rose-400/25 bg-rose-500/10 text-rose-200'
            : 'border-white/[0.07] bg-white/[0.03] text-slate-500',
        )}
      >
        {entry.rank}
      </span>

      <div className="min-w-0">
        <div className="truncate text-[13px] font-medium text-slate-100">{entry.label}</div>
        <div className="truncate font-mono text-[10.5px] text-slate-500">
          {entry.externalId} · {pluralize(entry.reachableRoles, 'role')} · {entry.reachableNodes} nodes
        </div>
      </div>

      <div className="hidden h-2 items-stretch gap-[2px] sm:flex" aria-hidden="true">
        {segments.map((segment) =>
          segment.count > 0 ? (
            <span
              key={segment.key}
              className="rounded-full transition-all duration-500"
              style={{
                width: `${(segment.count / maxReach) * 100}%`,
                backgroundColor: segment.color,
                opacity: segment.key === 'LOW' ? 0.55 : 1,
              }}
              title={`${segment.count} ${segment.key.toLowerCase()}`}
            />
          ) : null,
        )}
      </div>

      <div className="flex items-center justify-end gap-2">
        <span
          className={cn(
            'inline-flex min-w-[54px] items-center justify-center rounded-full border px-2 py-0.5 font-mono text-[10.5px]',
            entry.criticalResources > 0
              ? 'border-rose-400/25 bg-rose-500/10 text-rose-200'
              : 'border-white/[0.07] bg-white/[0.03] text-slate-500',
          )}
          title="Critical resources reached"
        >
          {entry.criticalResources} crit
        </span>
        <span className="w-[86px] text-right font-mono text-[11.5px] text-slate-200">
          {entry.reachableResources} <span className="text-slate-500">resources</span>
        </span>
        <ChevronRight
          className="hidden h-3.5 w-3.5 text-slate-600 transition group-hover:translate-x-0.5 group-hover:text-accent-300 sm:block"
          aria-hidden="true"
        />
      </div>
    </button>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-5" aria-hidden="true">
      <div className="h-16 w-2/3 animate-pulse rounded-2xl bg-white/[0.04]" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="panel h-[172px] animate-pulse bg-white/[0.02]" />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-7">
          <div className="panel h-[420px] animate-pulse bg-white/[0.02]" />
          <div className="panel h-[420px] animate-pulse bg-white/[0.02]" />
        </div>
        <div className="space-y-5 xl:col-span-5">
          <div className="panel h-[330px] animate-pulse bg-white/[0.02]" />
          <div className="panel h-[240px] animate-pulse bg-white/[0.02]" />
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight text-white">Priority findings</h2>
          <p className="mt-1 max-w-lg text-[12.5px] leading-relaxed text-slate-500">
            Highest-severity proofs first. Select one to light up its exact path in the graph explorer.
          </p>
        </div>
        <Link
          to="/app/findings"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[12px] font-medium text-slate-300 transition hover:border-white/20 hover:text-white"
        >
          View all {analysis.summary.totalFindings}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {findings.length === 0 ? (
        <EmptyState
          icon={ShieldAlert}
          title="No findings in this snapshot"
          description="The analyzer found no escalation paths to sensitive roles or resources, no circular inheritance and no shadow admins. That is a clean bill of health for this graph."
          className="mt-4 border-0 bg-transparent py-8 shadow-none"
        />
      ) : (
        <div className="mt-4 grid gap-2">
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
      label: 'Escalation paths',
      value: summary.escalationPaths,
      icon: GitBranch,
      color: '#22d3ee',
      soft: 'rgba(34,211,238,0.12)',
      to: '/app/findings?type=ESCALATION_PATH',
    },
    {
      key: 'CYCLE',
      label: 'Circular inheritance',
      value: summary.cycles,
      icon: RefreshCw,
      color: '#fbbf24',
      soft: 'rgba(251,191,36,0.12)',
      to: '/app/findings?type=CYCLE',
    },
    {
      key: 'SHADOW_ADMIN',
      label: 'Shadow admins',
      value: summary.shadowAdmins,
      icon: Crown,
      color: '#a78bfa',
      soft: 'rgba(167,139,250,0.12)',
      to: '/app/findings?type=SHADOW_ADMIN',
    },
  ];
  return (
    <section className="panel p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight text-white">Findings by severity</h2>
          <p className="mt-1 text-[12.5px] text-slate-500">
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
      <div className="mt-5 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-4">
        {typeCounts.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.key}
              to={item.to}
              className="group rounded-xl border border-white/[0.055] bg-white/[0.02] px-2.5 py-3 transition hover:border-white/[0.13] hover:bg-white/[0.04]"
            >
              <span
                className="flex h-7 w-7 items-center justify-center rounded-lg"
                style={{ backgroundColor: item.soft, color: item.color }}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <div className="mt-2.5 font-mono text-[20px] font-medium leading-none text-white">{item.value}</div>
              <div className="mt-1.5 text-[10.5px] leading-tight text-slate-500 group-hover:text-slate-400">
                {item.label}
              </div>
            </Link>
          );
        })}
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
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight text-white">Graph composition</h2>
          <p className="mt-1 text-[12.5px] text-slate-500">
            {pluralize(analysis.summary.totalNodes, 'node')} · {pluralize(analysis.summary.totalEdges, 'edge')}
          </p>
        </div>
        <Link
          to="/app/graph"
          className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-slate-400 transition hover:text-accent-200"
        >
          Explore
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {nodeCounts ? (
        <>
          <div className="mt-4 flex h-2.5 items-stretch gap-[2px]" aria-hidden="true">
            {NODE_TYPE_ORDER.map((type) =>
              nodeCounts[type] > 0 ? (
                <span
                  key={type}
                  className="rounded-full"
                  style={{
                    width: `${(nodeCounts[type] / Math.max(1, total)) * 100}%`,
                    backgroundColor: NODE_TYPE_META[type].color,
                    opacity: 0.85,
                  }}
                />
              ) : null,
            )}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-3">
            {NODE_TYPE_ORDER.map((type) => (
              <div key={type} className="flex items-center justify-between gap-2 text-[12px]">
                <span className="inline-flex items-center gap-2 text-slate-400">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: NODE_TYPE_META[type].color }}
                    aria-hidden="true"
                  />
                  {NODE_TYPE_META[type].plural}
                </span>
                <span className="font-mono text-[11.5px] text-slate-200">{nodeCounts[type]}</span>
              </div>
            ))}
          </div>
        </>
      ) : graphQuery.isError ? (
        <p className="mt-4 text-[12.5px] text-slate-500">Graph composition is unavailable right now.</p>
      ) : (
        <div className="mt-4 flex items-center gap-2 text-[12.5px] text-slate-500">
          <Spinner className="h-3.5 w-3.5" /> Loading node composition…
        </div>
      )}
    </section>
  );
}

function WhatIfCard({ hasFindings }: { hasFindings: boolean }) {
  return (
    <section className="panel relative overflow-hidden p-5 sm:p-6">
      <div
        className="pointer-events-none absolute -bottom-20 -right-16 h-56 w-56 rounded-full bg-accent-400/[0.08] blur-3xl"
        aria-hidden="true"
      />
      <div className="relative">
        <div className="eyebrow">What-if simulation</div>
        <h2 className="mt-2 text-[18px] font-semibold leading-snug tracking-tight text-white">
          Cut one edge. Watch the blast radius collapse.
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-slate-400">
          Select any edge in the graph explorer and remove it in memory. The full analyzer re-runs instantly —
          resolved paths, introduced findings and per-identity blast-radius deltas, with nothing persisted.
        </p>
        <ol className="mt-4 space-y-2">
          {[
            'Open the graph explorer and click any edge',
            'Choose “Remove edge in what-if”',
            'Review resolved findings and reachability deltas',
          ].map((step, index) => (
            <li key={step} className="flex items-center gap-2.5 text-[12.5px] text-slate-300">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-accent-400/25 bg-accent-400/10 font-mono text-[10px] text-accent-200">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Link to="/app/graph" className={buttonClass('primary', 'md')}>
            <FlaskConical className="h-4 w-4" aria-hidden="true" />
            Open what-if explorer
          </Link>
          {hasFindings ? (
            <span className="text-[11.5px] text-slate-500">Try removing a GRANTS edge into a break-glass policy.</span>
          ) : null}
        </div>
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
            <span className="text-slate-600">·</span>
            <SourceBadge source={snapshot.source} />
          </span>
        }
        title="Access overview"
        description={
          <>
            <span className="font-medium text-slate-200">{snapshot.label}</span> analyzed {timeAgo(snapshot.createdAt)} —{' '}
            {summary.userCount} identities, {pluralize(summary.criticalResourceCount, 'critical resource')} and{' '}
            {pluralize(summary.totalEdges, 'edge')} in scope.
          </>
        }
        actions={
          <>
            <Link to="/app/findings" className={buttonClass('secondary', 'sm')}>
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              Findings
            </Link>
            {snapshots.length > 1 ? (
              <Link to="/app/drift" className={buttonClass('secondary', 'sm')}>
                <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
                View drift
              </Link>
            ) : null}
            <Link to="/app/graph" className={buttonClass('primary', 'sm')}>
              <Network className="h-3.5 w-3.5" aria-hidden="true" />
              Explore graph
            </Link>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Critical escalation paths"
          value={summary.criticalEscalationPaths}
          icon={GitBranch}
          accent={SEVERITY_META.CRITICAL.color}
          sub={
            <>
              <span className="font-mono text-slate-200">{summary.highEscalationPaths}</span> high ·{' '}
              <span className="font-mono text-slate-200">{summary.escalationPaths}</span> total escalation paths
            </>
          }
          footer={
            <div className="relative mt-3">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.05]">
                <div
                  className="h-full rounded-full bg-rose-400/90 transition-all duration-500"
                  style={{ width: `${criticalShare}%` }}
                />
              </div>
              <div className="mt-1.5 font-mono text-[10px] text-slate-500">
                {criticalShare}% of paths terminate at critical assets
              </div>
            </div>
          }
          linkTo="/app/findings?type=ESCALATION_PATH&severity=CRITICAL"
          linkLabel="Inspect critical paths"
        />

        <StatCard
          label="Circular inheritance"
          value={summary.cycles}
          icon={RefreshCw}
          accent={summary.cycles === 0 ? '#34d399' : '#fbbf24'}
          sub={
            summary.cycles === 0
              ? 'No loops found by Tarjan SCC across the inheritance graph.'
              : `${pluralize(summary.cycles, 'cycle')} detected — permissions can propagate around a loop.`
          }
          linkTo="/app/findings?type=CYCLE"
          linkLabel={summary.cycles === 0 ? 'Review cycle analysis' : 'Inspect cycles'}
        />

        <StatCard
          label="Shadow admins"
          value={summary.shadowAdmins}
          icon={Crown}
          accent="#a78bfa"
          sub={
            <>
              Identities reaching ≥ 60% of all critical resources — at least{' '}
              <span className="font-mono text-slate-200">
                {Math.max(2, Math.ceil(summary.criticalResourceCount * 0.6))}
              </span>{' '}
              of {summary.criticalResourceCount}.
            </>
          }
          linkTo="/app/findings?type=SHADOW_ADMIN"
          linkLabel="Inspect shadow admins"
        />

        <StatCard
          label="Critical resources"
          value={summary.criticalResourceCount}
          icon={Database}
          accent="#22d3ee"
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
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold tracking-tight text-white">Blast radius ranking</h2>
                <p className="mt-1 max-w-lg text-[12.5px] leading-relaxed text-slate-500">
                  Resources each identity can reach by DFS traversal, ranked by total reach then critical exposure.
                  Select a row to inspect the identity in the graph.
                </p>
              </div>
              <div className="hidden items-center gap-3 pt-1 text-[10.5px] text-slate-500 sm:flex">
                {(['CRITICAL', 'HIGH', 'MEDIUM'] as const).map((key) => (
                  <span key={key} className="inline-flex items-center gap-1.5">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: SEVERITY_META[key].color }}
                    />
                    {SEVERITY_META[key].label}
                  </span>
                ))}
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
                  Low
                </span>
              </div>
            </div>

            {blastRadius.length === 0 ? (
              <EmptyState
                icon={Database}
                title="No identities in this snapshot"
                description="Blast radius ranking needs at least one USER node. Add identities to your policy export and upload it again."
                className="mt-4 border-0 bg-transparent py-8 shadow-none"
              />
            ) : (
              <>
                <div className="mt-4 divide-y divide-white/[0.04]">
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
                  <div className="mt-3 flex items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
                    <span className="text-[11.5px] text-slate-500">
                      Showing {displayedBlast.length} of {blastRadius.length} identities
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={showAllBlast ? ChevronUp : ChevronDown}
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

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-1 text-[11.5px] text-slate-600">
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
