import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  ArrowUpRight,
  FileDiff,
  Network,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { NoSnapshots } from '../components/NoSnapshots';
import { PathView } from '../components/PathView';
import {
  Button,
  EmptyState,
  ErrorBlock,
  FindingTypeBadge,
  LoadingBlock,
  Notice,
  PageHeader,
  SeverityBadge,
  SourceBadge,
  buttonClass,
} from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { canWrite } from '../lib/permissions';
import {
  SEMANTIC_COLORS,
  SEVERITY_META,
  edgeTripleKey,
  edgeTypeLabel,
} from '../lib/presentation';
import { useShell } from '../lib/shell';
import type { DriftEdge, DriftFinding, DriftReport, DriftSummary, Snapshot } from '../lib/types';
import { cn, errorMessage, formatDateShort, pluralize, timeAgo } from '../lib/utils';

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function edgeKey(edge: Pick<DriftEdge, 'source' | 'target' | 'edgeType'>): string {
  return edgeTripleKey(edge.source, edge.target, edge.edgeType);
}

function countTriggered(findings: DriftFinding[], edge: DriftEdge): number {
  const key = edgeKey(edge);
  return findings.filter((item) => item.triggeringEdges.some((trigger) => edgeKey(trigger) === key)).length;
}

/* -------------------------------------------------------------------------- */
/* Snapshot picker                                                            */
/* -------------------------------------------------------------------------- */

function SnapshotPicker({
  label,
  tone,
  value,
  snapshots,
  onChange,
}: {
  label: string;
  tone: 'base' | 'compare';
  value: string;
  snapshots: Snapshot[];
  onChange: (id: string) => void;
}) {
  const selected = snapshots.find((snapshot) => snapshot.id === value);
  return (
    <label className="block min-w-0 flex-1">
      <span className="mb-1.5 flex items-center gap-2 font-mono text-[9.5px] font-medium uppercase tracking-[0.14em] text-ink-400">
        <span
          className={cn(
            'h-1.5 w-1.5 rounded-full',
            tone === 'base' ? 'bg-ink-500' : 'bg-info',
          )}
          aria-hidden="true"
        />
        {label}
      </span>
      <div className="relative">
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-full cursor-pointer appearance-none truncate rounded-md border border-line-strong bg-raised pl-3 pr-8 font-mono text-[11.5px] font-medium text-ink-900 outline-none transition-colors hover:border-ink-500 focus:border-accent-500 focus-visible:ring-2 focus-visible:ring-accent-500/25"
        >
          {snapshots.map((snapshot) => (
            <option key={snapshot.id} value={snapshot.id}>
              {snapshot.label} · {snapshot.totalNodes}n / {snapshot.totalEdges}e
            </option>
          ))}
        </select>
        <span
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[10px] text-ink-400"
          aria-hidden="true"
        >
          ▾
        </span>
      </div>
      {selected ? (
        <span className="mt-1.5 block truncate text-[11px] text-ink-400">
          Captured {formatDateShort(selected.createdAt)} · {timeAgo(selected.createdAt)} ·{' '}
          {selected.source === 'demo'
            ? 'demo dataset'
            : selected.source.replace('upload_', '').toUpperCase() + ' upload'}
        </span>
      ) : null}
    </label>
  );
}

/* -------------------------------------------------------------------------- */
/* KPI strip                                                                  */
/* -------------------------------------------------------------------------- */

type KpiTone = 'critical' | 'high' | 'safe' | 'neutral';

const KPI_VALUE_TONE: Record<KpiTone, string> = {
  critical: 'text-critical',
  high: 'text-high',
  safe: 'text-safe',
  neutral: 'text-ink-950',
};

const KPI_RAIL_TONE: Record<KpiTone, string> = {
  critical: 'bg-critical',
  high: 'bg-high',
  safe: 'bg-safe',
  neutral: 'bg-ink-300',
};

function KpiCell({
  label,
  value,
  sub,
  tone = 'neutral',
}: {
  label: string;
  value: ReactNode;
  sub: ReactNode;
  tone?: KpiTone;
}) {
  return (
    <div className="relative min-w-0 bg-paper px-4 py-3.5">
      <span
        className={cn('absolute inset-x-0 top-0 h-[2px]', KPI_RAIL_TONE[tone])}
        aria-hidden="true"
      />
      <div className="font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-ink-400">
        {label}
      </div>
      <div
        className={cn(
          'mt-2 font-mono text-[26px] font-semibold leading-none tracking-[-0.03em]',
          KPI_VALUE_TONE[tone],
        )}
      >
        {value}
      </div>
      <div className="mt-2.5 text-[11.5px] leading-relaxed text-ink-500">{sub}</div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Diff rows                                                                  */
/* -------------------------------------------------------------------------- */

function EdgeDiffRow({
  edge,
  tone,
  triggered,
  onInspect,
}: {
  edge: DriftEdge;
  tone: 'added' | 'removed';
  triggered: number;
  onInspect: () => void;
}) {
  const positive = tone === 'added';
  const sign = positive ? '+' : '−';
  const signTone = positive
    ? 'border-safe/35 bg-safe/10 text-safe'
    : 'border-critical/35 bg-critical/10 text-critical';
  const rowTone = positive
    ? 'bg-safe/[0.055] hover:bg-safe/[0.085]'
    : 'bg-critical/[0.055] hover:bg-critical/[0.085]';
  const typeTone = positive ? 'text-safe' : 'text-critical';

  return (
    <div
      className={cn(
        'group grid grid-cols-[24px_minmax(0,1fr)_auto] items-start gap-2.5 px-3 py-2.5 transition-colors sm:px-4',
        rowTone,
      )}
    >
      <span
        className={cn(
          'flex h-6 w-6 items-center justify-center rounded border font-mono text-[13px] font-semibold leading-none',
          signTone,
        )}
        aria-hidden="true"
      >
        {sign}
      </span>

      <div className="min-w-0">
        <code className="block break-all font-mono text-[11.5px] leading-relaxed text-ink-900">
          <span className="text-ink-950">{edge.source}</span>
          <span className="mx-1 text-ink-400">-[</span>
          <span className={cn('font-semibold', typeTone)}>{edge.edgeType}</span>
          <span className="mx-1 text-ink-400">]-&gt;</span>
          <span className="text-ink-950">{edge.target}</span>
        </code>
        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11.5px] leading-snug text-ink-500">
          <span className="font-medium text-ink-700">{edge.sourceLabel}</span>
          <span className="text-ink-400" aria-hidden="true">
            →
          </span>
          <span className="font-medium text-ink-700">{edge.targetLabel}</span>
          <span className="text-ink-300" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-400">
            {edgeTypeLabel(edge.edgeType)}
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
          {triggered > 0 ? (
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-medium leading-none',
                positive
                  ? 'border-critical/30 bg-critical/10 text-critical'
                  : 'border-safe/30 bg-safe/10 text-safe',
              )}
            >
              {triggered} {positive ? 'new' : 'resolved'} {pluralize(triggered, 'finding')}
            </span>
          ) : (
            <span className="text-ink-400">
              No {positive ? 'new' : 'resolved'} findings depend on this edge
            </span>
          )}
          {triggered > 0 ? (
            <span className="font-mono text-[9.5px] text-ink-400">triggering edge</span>
          ) : null}
        </div>
      </div>

      <button
        type="button"
        onClick={onInspect}
        aria-label={`Inspect ${edge.source} to ${edge.target} in graph`}
        className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-line-strong bg-paper px-2 font-mono text-[9.5px] font-medium uppercase tracking-[0.04em] text-ink-700 transition-colors hover:border-ink-500 hover:bg-mist hover:text-ink-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/60"
        title="Inspect this change in the compare snapshot graph"
      >
        <Network className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Inspect in Graph</span>
      </button>
    </div>
  );
}

function HunkHeader({
  sign,
  name,
  count,
  tone,
}: {
  sign: '+' | '−';
  name: string;
  count: number;
  tone: 'safe' | 'critical';
}) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-line bg-inset/80 px-3 py-1.5 font-mono text-[9.5px] sm:px-4">
      <span
        className={cn(
          'font-medium tracking-[0.04em]',
          tone === 'safe' ? 'text-safe' : 'text-critical',
        )}
      >
        @@ {sign}
        {name} ({count}) @@
      </span>
      <span className="uppercase tracking-[0.12em] text-ink-400">
        {sign === '+' ? 'added' : 'removed'}
      </span>
    </div>
  );
}

function EmptyDiffRow({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 bg-paper px-3 py-3 text-[11.5px] text-ink-400 sm:px-4">
      <span className="font-mono text-[11px] text-ink-300" aria-hidden="true">
        ~
      </span>
      {children}
    </div>
  );
}

function NodeInventoryDiff({ report }: { report: DriftReport }) {
  const { summary, addedNodes, removedNodes, changedNodes, base } = report;
  const unchanged =
    summary.addedNodeCount + summary.removedNodeCount + summary.changedNodeCount === 0;

  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 sm:px-5">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-raised text-ink-500">
            <FileDiff className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[14px] font-semibold tracking-[-0.015em] text-ink-950">
                Node inventory
              </h2>
              <span className="rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[9px] text-ink-400">
                nodes.diff
              </span>
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-500">
              Identities, groups, roles, policies and resources across both snapshots.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 font-mono text-[10px]">
          <span className="text-safe">+{summary.addedNodeCount}</span>
          <span className="text-critical">−{summary.removedNodeCount}</span>
          <span className="text-high">~{summary.changedNodeCount}</span>
        </div>
      </div>

      {unchanged ? (
        <div className="flex items-start gap-2.5 border-t border-line px-4 py-3 text-[12px] leading-relaxed text-ink-500 sm:px-5">
          <span className="font-mono text-[11px] text-ink-400" aria-hidden="true">
            ~
          </span>
          <span>
            Node inventory unchanged — {base.totalNodes} nodes with identical types, labels and
            sensitivities in both snapshots.
          </span>
        </div>
      ) : (
        <div className="divide-y divide-line border-t border-line">
          {addedNodes.map((node) => (
            <div
              key={`added-${node.externalId}`}
              className="grid grid-cols-[24px_minmax(0,1fr)] items-start gap-2.5 bg-safe/[0.055] px-3 py-2.5 sm:px-4"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded border border-safe/35 bg-safe/10 font-mono text-[11px] font-semibold leading-none text-safe">
                +
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[12px] font-medium text-ink-950">{node.label}</span>
                  <span className="rounded border border-safe/30 bg-safe/10 px-1.5 py-0.5 font-mono text-[8.5px] uppercase leading-none tracking-[0.08em] text-safe">
                    Added
                  </span>
                </div>
                <div className="mt-0.5 break-all font-mono text-[10px] text-ink-500">
                  {node.externalId} · {node.nodeType} · {node.sensitivity}
                </div>
              </div>
            </div>
          ))}
          {removedNodes.map((node) => (
            <div
              key={`removed-${node.externalId}`}
              className="grid grid-cols-[24px_minmax(0,1fr)] items-start gap-2.5 bg-critical/[0.055] px-3 py-2.5 sm:px-4"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded border border-critical/35 bg-critical/10 font-mono text-[11px] font-semibold leading-none text-critical">
                −
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[12px] font-medium text-ink-950">{node.label}</span>
                  <span className="rounded border border-critical/30 bg-critical/10 px-1.5 py-0.5 font-mono text-[8.5px] uppercase leading-none tracking-[0.08em] text-critical">
                    Removed
                  </span>
                </div>
                <div className="mt-0.5 break-all font-mono text-[10px] text-ink-500">
                  {node.externalId} · {node.nodeType} · {node.sensitivity}
                </div>
              </div>
            </div>
          ))}
          {changedNodes.map((node) => (
            <div
              key={`changed-${node.externalId}`}
              className="grid grid-cols-[24px_minmax(0,1fr)] items-start gap-2.5 bg-high/[0.055] px-3 py-2.5 sm:px-4"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded border border-high/35 bg-high/10 font-mono text-[11px] font-semibold leading-none text-high">
                ~
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="break-all font-mono text-[11px] font-medium text-ink-950">
                    {node.externalId}
                  </span>
                  <span className="rounded border border-high/30 bg-high/10 px-1.5 py-0.5 font-mono text-[8.5px] uppercase leading-none tracking-[0.08em] text-high">
                    Changed
                  </span>
                </div>
                <div className="mt-1 break-words font-mono text-[10px] leading-relaxed text-ink-500">
                  <span className="text-critical">
                    − {node.beforeLabel} ({node.beforeNodeType}, {node.beforeSensitivity})
                  </span>
                  <br />
                  <span className="text-safe">
                    + {node.afterLabel} ({node.afterNodeType}, {node.afterSensitivity})
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Finding cards                                                              */
/* -------------------------------------------------------------------------- */

function DriftFindingCard({
  item,
  tone,
  defaultOpen = false,
}: {
  item: DriftFinding;
  tone: 'new' | 'resolved';
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const { finding, triggeringEdges } = item;
  const severity = SEVERITY_META[finding.severity] ?? SEVERITY_META.MEDIUM;
  const emphasized = useMemo(
    () => new Set(triggeringEdges.map((edge) => edgeKey(edge))),
    [triggeringEdges],
  );
  const positive = tone === 'new';
  const railColor = positive ? severity.color : SEMANTIC_COLORS.safe;

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-md border transition-colors duration-150',
        open
          ? 'border-line-strong bg-raised'
          : 'border-line bg-paper hover:border-line-strong hover:bg-raised/70',
      )}
    >
      <span
        className="absolute inset-y-0 left-0 w-[3px]"
        style={{ backgroundColor: railColor }}
        aria-hidden="true"
      />
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-start gap-3 py-3 pl-4 pr-3 text-left"
        aria-expanded={open}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <SeverityBadge severity={finding.severity} />
            <FindingTypeBadge type={finding.findingType} />
            {!positive ? (
              <span className="inline-flex items-center gap-1 rounded border border-safe/30 bg-safe/10 px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase leading-none tracking-[0.08em] text-safe">
                Resolved
              </span>
            ) : null}
          </div>
          <div className="mt-2 text-[12.5px] font-medium leading-snug tracking-[-0.005em] text-ink-950">
            {finding.title}
          </div>
          <div className="mt-1 break-all font-mono text-[10px] leading-relaxed text-ink-400">
            {finding.sourceExternalId}
            {finding.targetExternalId ? ` → ${finding.targetExternalId}` : ''} ·{' '}
            {pluralize(finding.path.edges.length, 'edge')}
          </div>
          {triggeringEdges.length > 0 ? (
            <div className="mt-2.5 space-y-1.5">
              <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-400">
                {positive ? 'Triggered by added edge' : 'Resolved by removed edge'}
                {triggeringEdges.length > 1 ? 's' : ''}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {triggeringEdges.map((edge) => (
                  <span
                    key={edgeKey(edge)}
                    className="inline-flex max-w-full flex-wrap items-center gap-x-1 rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[9.5px] leading-relaxed text-ink-500"
                  >
                    <span className="break-all text-ink-800">{edge.sourceLabel}</span>
                    <span className={positive ? 'text-critical' : 'text-safe'}>
                      —[{edge.edgeType}]→
                    </span>
                    <span className="break-all text-ink-800">{edge.targetLabel}</span>
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        <span
          className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded border border-line bg-canvas font-mono text-[12px] leading-none text-ink-500"
          aria-hidden="true"
        >
          {open ? '−' : '+'}
        </span>
      </button>

      {open ? (
        <div className="border-t border-line px-4 py-4">
          <p className="mb-3 text-[12px] leading-relaxed text-ink-500">{finding.description}</p>
          <PathView finding={finding} emphasizedEdges={emphasized} accentColor={railColor} />
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Verdict                                                                    */
/* -------------------------------------------------------------------------- */

function riskHeadline(summary: DriftSummary): {
  tone: 'severe' | 'neutral' | 'reduced' | 'info';
  title: string;
  body: string;
} {
  const newTotal = summary.newFindingCount;
  const hasNew = newTotal > 0;
  const newBreakdown = [
    `${summary.newCriticalEscalationPathCount} critical`,
    `${summary.newHighEscalationPathCount} high`,
  ];
  if (hasNew) {
    const severe = summary.newCriticalEscalationPathCount > 0 || summary.newCycleCount > 0;
    const pieces: string[] = [];
    pieces.push(
      `${pluralize(summary.addedEdgeCount, 'added edge')} introduced ${pluralize(newTotal, 'new finding')}`,
    );
    pieces.push(`(${newBreakdown.join(' / ')} escalation paths`);
    if (summary.newCycleCount > 0) {
      pieces[pieces.length - 1] += `, ${summary.newCycleCount} new ${summary.newCycleCount === 1 ? 'cycle' : 'cycles'}`;
    }
    if (summary.newShadowAdminCount > 0) {
      pieces[pieces.length - 1] += `, ${summary.newShadowAdminCount} new shadow ${summary.newShadowAdminCount === 1 ? 'admin' : 'admins'}`;
    }
    pieces[pieces.length - 1] += ')';
    if (summary.resolvedFindingCount > 0) {
      pieces.push(`while ${pluralize(summary.resolvedFindingCount, 'finding')} resolved`);
    }
    return {
      tone: severe ? 'severe' : 'neutral',
      title: severe ? 'Risk increased between these snapshots' : 'New exposure appeared between these snapshots',
      body: `${pieces.join(' ')}.`,
    };
  }
  if (summary.resolvedFindingCount > 0) {
    return {
      tone: 'reduced',
      title: 'Risk reduced — no new findings introduced',
      body: `${pluralize(summary.removedEdgeCount, 'removed edge')} resolved ${pluralize(summary.resolvedFindingCount, 'finding')} (${summary.resolvedEscalationPathCount} paths, ${summary.resolvedCycleCount} cycles, ${summary.resolvedShadowAdminCount} shadow admins), and the change introduced nothing new.`,
    };
  }
  if (
    summary.addedEdgeCount +
      summary.removedEdgeCount +
      summary.addedNodeCount +
      summary.removedNodeCount +
      summary.changedNodeCount >
    0
  ) {
    return {
      tone: 'info',
      title: 'Graph changed, finding set stayed the same',
      body: `${summary.addedEdgeCount} added and ${summary.removedEdgeCount} removed edges did not introduce or resolve any findings. All ${summary.persistingFindingCount} findings persist across both snapshots.`,
    };
  }
  return {
    tone: 'info',
    title: 'No drift detected',
    body: 'Both snapshots contain the same nodes, edges and findings. Access is identical between these two points in time.',
  };
}

/* -------------------------------------------------------------------------- */
/* Results                                                                    */
/* -------------------------------------------------------------------------- */

function DriftResults({
  report,
  onOpenCompare,
  onInspectEdge,
}: {
  report: DriftReport;
  onOpenCompare: () => void;
  onInspectEdge: (edge: DriftEdge) => void;
}) {
  const { base, compare, summary, addedEdges, removedEdges, newFindings, resolvedFindings } = report;
  const headline = riskHeadline(summary);
  const [showAllNew, setShowAllNew] = useState(false);
  const visibleNew = showAllNew ? newFindings : newFindings.slice(0, 6);
  const resolvedDefaultOpen = resolvedFindings.length <= 3;

  const verdictTone =
    headline.tone === 'severe'
      ? 'border-l-critical'
      : headline.tone === 'reduced'
        ? 'border-l-safe'
        : 'border-l-line-strong';
  const verdictEyebrowTone =
    headline.tone === 'severe'
      ? 'text-critical'
      : headline.tone === 'reduced'
        ? 'text-safe'
        : 'text-ink-500';

  const newFindingsTone: KpiTone =
    summary.newCriticalFindingCount > 0
      ? 'critical'
      : summary.newFindingCount > 0
        ? 'high'
        : 'neutral';

  return (
    <div className="space-y-4">
      {/* Verdict */}
      <section className={cn('panel border-l-2 px-4 py-4 sm:px-5', verdictTone)}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div
              className={cn(
                'font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em]',
                verdictEyebrowTone,
              )}
            >
              Drift verdict
            </div>
            <h2 className="mt-1.5 text-[18px] font-semibold leading-snug tracking-[-0.025em] text-ink-950 sm:text-[21px]">
              {headline.title}
            </h2>
            <p className="mt-1.5 max-w-4xl text-[12.5px] leading-relaxed text-ink-500">
              {headline.body}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <span className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-canvas px-2.5 font-mono text-[10px] text-ink-600">
              <span className="font-semibold text-safe">+{addedEdges.length}</span> added
            </span>
            <span className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-canvas px-2.5 font-mono text-[10px] text-ink-600">
              <span className="font-semibold text-critical">−{removedEdges.length}</span> removed
            </span>
            <button
              type="button"
              onClick={onOpenCompare}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line-strong bg-raised px-2.5 text-[11.5px] font-medium text-ink-900 transition-colors hover:border-ink-500 hover:bg-mist hover:text-ink-950"
            >
              Open compare snapshot in graph
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Mono KPI strip */}
      <div className="grid gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-2 xl:grid-cols-4">
        <KpiCell
          tone={summary.newCriticalEscalationPathCount > 0 ? 'critical' : 'neutral'}
          label="New critical paths"
          value={`+${summary.newCriticalEscalationPathCount}`}
          sub={
            <>
              {summary.newHighEscalationPathCount} new high{' '}
              {pluralize(summary.newHighEscalationPathCount, 'path')} ·{' '}
              {summary.newCriticalFindingCount} new critical{' '}
              {pluralize(summary.newCriticalFindingCount, 'finding')}
            </>
          }
        />
        <KpiCell
          tone={newFindingsTone}
          label="New findings"
          value={`+${summary.newFindingCount}`}
          sub={
            <>
              {summary.newEscalationPathCount} paths · {summary.newCycleCount}{' '}
              {pluralize(summary.newCycleCount, 'cycle')} · {summary.newShadowAdminCount} shadow{' '}
              {pluralize(summary.newShadowAdminCount, 'admin')}
            </>
          }
        />
        <KpiCell
          tone={summary.resolvedFindingCount > 0 ? 'safe' : 'neutral'}
          label="Resolved findings"
          value={summary.resolvedFindingCount > 0 ? `−${summary.resolvedFindingCount}` : '0'}
          sub={
            <>
              {summary.resolvedEscalationPathCount} paths · {summary.resolvedCycleCount}{' '}
              {pluralize(summary.resolvedCycleCount, 'cycle')} · {summary.resolvedShadowAdminCount}{' '}
              shadow {pluralize(summary.resolvedShadowAdminCount, 'admin')}
            </>
          }
        />
        <KpiCell
          label="Edge delta"
          value={
            <span className="flex items-baseline gap-1.5">
              <span className="text-safe">+{summary.addedEdgeCount}</span>
              <span className="text-[16px] font-normal text-ink-300">/</span>
              <span className="text-critical">−{summary.removedEdgeCount}</span>
            </span>
          }
          sub={
            <>
              {summary.addedNodeCount} added, {summary.removedNodeCount} removed,{' '}
              {summary.changedNodeCount} changed nodes
            </>
          }
        />
      </div>

      {/* Ledger strip */}
      <div className="panel flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 font-mono text-[10px] text-ink-500 sm:px-5">
        <span>
          persisting <span className="text-ink-900">{summary.persistingFindingCount}</span>
        </span>
        <span>
          new critical{' '}
          <span className={summary.newCriticalFindingCount > 0 ? 'text-critical' : 'text-ink-900'}>
            +{summary.newCriticalFindingCount}
          </span>
        </span>
        <span>
          resolved critical{' '}
          <span
            className={summary.resolvedCriticalFindingCount > 0 ? 'text-safe' : 'text-ink-900'}
          >
            −{summary.resolvedCriticalFindingCount}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          compare source <SourceBadge source={compare.source} />
        </span>
        <span className="ml-auto hidden text-ink-400 sm:inline">
          {base.totalNodes} → {compare.totalNodes} nodes · {base.totalEdges} → {compare.totalEdges}{' '}
          edges
        </span>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        {/* Left: git-diff stream */}
        <div className="min-w-0 space-y-4 xl:col-span-7">
          <section className="panel overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 sm:px-5">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-raised text-ink-500">
                  <FileDiff className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[14px] font-semibold tracking-[-0.015em] text-ink-950">
                      Edge changes
                    </h2>
                    <span className="rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[9px] text-ink-400">
                      edges.diff
                    </span>
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-ink-500">
                    What moved in the access graph — and how many drift findings each edge sits on.
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded border border-line bg-canvas px-2 py-1 font-mono text-[10px] text-ink-500">
                <span className="text-safe">+{addedEdges.length}</span>{' '}
                <span className="text-critical">−{removedEdges.length}</span>{' '}
                <span className="text-ink-400">changed</span>
              </span>
            </div>

            <div className="border-t border-line">
              <HunkHeader sign="+" name="added_edges" count={addedEdges.length} tone="safe" />
              {addedEdges.length === 0 ? (
                <EmptyDiffRow>No edges were added in the compare snapshot.</EmptyDiffRow>
              ) : (
                <div className="divide-y divide-line">
                  {addedEdges.map((edge) => {
                    const triggered = countTriggered(newFindings, edge);
                    return (
                      <EdgeDiffRow
                        key={edgeKey(edge)}
                        edge={edge}
                        tone="added"
                        triggered={triggered}
                        onInspect={() => onInspectEdge(edge)}
                      />
                    );
                  })}
                </div>
              )}

              <HunkHeader sign="−" name="removed_edges" count={removedEdges.length} tone="critical" />
              {removedEdges.length === 0 ? (
                <EmptyDiffRow>No edges were removed in the compare snapshot.</EmptyDiffRow>
              ) : (
                <div className="divide-y divide-line">
                  {removedEdges.map((edge) => {
                    const triggered = countTriggered(resolvedFindings, edge);
                    return (
                      <EdgeDiffRow
                        key={edgeKey(edge)}
                        edge={edge}
                        tone="removed"
                        triggered={triggered}
                        onInspect={() => onInspectEdge(edge)}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          <NodeInventoryDiff report={report} />
        </div>

        {/* Right: new & resolved findings */}
        <div className="min-w-0 space-y-4 xl:col-span-5">
          <section className="panel p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3.5">
              <div className="flex min-w-0 items-start gap-2.5">
                <ShieldAlert
                  className={cn(
                    'mt-0.5 h-4 w-4 shrink-0',
                    newFindings.length > 0 ? 'text-critical' : 'text-ink-400',
                  )}
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <h2 className="text-[14px] font-semibold tracking-[-0.015em] text-ink-950">
                    New findings
                  </h2>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-ink-500">
                    Present in <span className="text-ink-700">{compare.label}</span> but not in{' '}
                    <span className="text-ink-700">{base.label}</span>. Expand a row to see the
                    proof path with the triggering added edge highlighted.
                  </p>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center rounded border border-line-strong bg-canvas px-2 py-0.5 font-mono text-[10px] font-medium text-ink-700">
                +{newFindings.length} new
              </span>
            </div>

            {newFindings.length === 0 ? (
              <div className="mt-3.5 flex items-start gap-2.5 rounded-md border border-line bg-canvas px-3.5 py-3 text-[12px] leading-relaxed text-ink-500">
                <span className="mt-0.5 font-mono text-[11px] text-safe" aria-hidden="true">
                  ✓
                </span>
                <span>
                  <span className="font-medium text-ink-900">No new findings.</span> This change did
                  not introduce any new escalation paths, circular inheritance or shadow admins.
                </span>
              </div>
            ) : (
              <>
                <div className="mt-3.5 space-y-2">
                  {visibleNew.map((item) => (
                    <DriftFindingCard key={item.finding.key} item={item} tone="new" />
                  ))}
                </div>
                {newFindings.length > 6 ? (
                  <div className="mt-3.5 flex justify-center">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setShowAllNew((value) => !value)}
                    >
                      {showAllNew ? 'Show fewer' : `Show all ${newFindings.length} new findings`}
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </section>

          <section className="panel p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3.5">
              <div className="flex min-w-0 items-start gap-2.5">
                <ShieldCheck
                  className={cn(
                    'mt-0.5 h-4 w-4 shrink-0',
                    resolvedFindings.length > 0 ? 'text-safe' : 'text-ink-400',
                  )}
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <h2 className="text-[14px] font-semibold tracking-[-0.015em] text-ink-950">
                    Resolved findings
                  </h2>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-ink-500">
                    Present in <span className="text-ink-700">{base.label}</span> but no longer in{' '}
                    <span className="text-ink-700">{compare.label}</span>. The removed edge on each
                    proof path is highlighted.
                  </p>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center rounded border border-line-strong bg-canvas px-2 py-0.5 font-mono text-[10px] font-medium text-ink-700">
                −{resolvedFindings.length} resolved
              </span>
            </div>

            {resolvedFindings.length === 0 ? (
              <p className="mt-3.5 rounded-md border border-dashed border-line px-3.5 py-3 text-[12px] leading-relaxed text-ink-400">
                Nothing was resolved by this change — every finding in the base snapshot still
                exists in the compare snapshot.
              </p>
            ) : (
              <div className="mt-3.5 space-y-2">
                {resolvedFindings.map((item) => (
                  <DriftFindingCard
                    key={item.finding.key}
                    item={item}
                    tone="resolved"
                    defaultOpen={resolvedDefaultOpen}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Page                                                                       */
/* -------------------------------------------------------------------------- */

export function DriftPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { demoEnabled } = useAuth();
  const {
    workspace,
    snapshots,
    snapshotsLoading,
    snapshotsError,
    refetchSnapshots,
    selectedSnapshotId,
    selectSnapshot,
  } = useShell();

  const canWriteWorkspace = canWrite(workspace.role);

  const [baseId, setBaseId] = useState<string | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);

  useEffect(() => {
    if (snapshots.length === 0) return;
    setCompareId((current) => {
      if (current && snapshots.some((snapshot) => snapshot.id === current)) return current;
      if (selectedSnapshotId && snapshots.some((snapshot) => snapshot.id === selectedSnapshotId)) {
        return selectedSnapshotId;
      }
      return snapshots[0].id;
    });
    setBaseId((current) => {
      if (current && snapshots.some((snapshot) => snapshot.id === current)) return current;
      return snapshots[1]?.id ?? snapshots[0].id;
    });
  }, [snapshots, selectedSnapshotId]);

  const bothSelected = !!baseId && !!compareId && baseId !== compareId;

  const driftQuery = useQuery({
    queryKey: ['drift', workspace.id, baseId, compareId],
    queryFn: () => api.drift(workspace.id, baseId!, compareId!),
    enabled: bothSelected,
    staleTime: 60_000,
  });

  const demoMutation = useMutation({
    mutationFn: () => api.loadDemo(workspace.id),
    onSuccess: async (response) => {
      await queryClient.invalidateQueries({ queryKey: ['snapshots', workspace.id] });
      const newest = response.snapshots[0];
      if (newest) selectSnapshot(newest.id);
    },
  });

  const handleBaseChange = (id: string) => {
    if (id === compareId) {
      const alternative = snapshots.find((snapshot) => snapshot.id !== id);
      if (alternative) setCompareId(alternative.id);
    }
    setBaseId(id);
  };

  const handleCompareChange = (id: string) => {
    if (id === baseId) {
      const alternative = snapshots.find((snapshot) => snapshot.id !== id);
      if (alternative) setBaseId(alternative.id);
    }
    setCompareId(id);
  };

  const handleSwap = () => {
    setBaseId(compareId);
    setCompareId(baseId);
  };

  if (snapshotsLoading && snapshots.length === 0) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Snapshot drift" title="Drift analysis" description="Loading snapshots…" />
        <LoadingBlock label="Loading snapshots…" />
      </div>
    );
  }

  if (snapshotsError && snapshots.length === 0) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Snapshot drift" title="Drift analysis" />
        <ErrorBlock message={snapshotsError} onRetry={refetchSnapshots} />
      </div>
    );
  }

  if (snapshots.length === 0) {
    return (
      <div className="space-y-4">
        <PageHeader
          eyebrow="Snapshot drift"
          title="Drift analysis"
          description="Compare two snapshots to see which edges changed, which findings appeared and which were resolved."
        />
        <NoSnapshots
          title="Drift needs two snapshots"
          description={
            canWriteWorkspace
              ? demoEnabled
                ? 'This workspace has no snapshots yet. Load the 60-node enterprise demo to get a baseline and a post-change snapshot, or upload two exports of your own.'
                : 'This workspace has no snapshots yet. Upload two exports of your own to compare them.'
              : 'This workspace has no snapshots yet. An owner or editor needs to add two snapshots before drift can be compared.'
          }
        />
      </div>
    );
  }

  if (snapshots.length < 2) {
    return (
      <div className="space-y-4">
        <PageHeader
          eyebrow="Snapshot drift"
          title="Drift analysis"
          description="Compare two snapshots to see which edges changed, which findings appeared and which were resolved."
        />
        <EmptyState
          title="Drift needs two snapshots"
          description={
            canWriteWorkspace
              ? `This workspace has ${pluralize(snapshots.length, 'snapshot')}. ${demoEnabled ? 'Add the enterprise demo pair — a baseline and a post-change snapshot — or upload' : 'Upload'} another export to compare against ${snapshots[0].label}.`
              : `This workspace has ${pluralize(snapshots.length, 'snapshot')}. Drift needs two snapshots to compare — ask an owner or editor to add another one.`
          }
        >
          {canWriteWorkspace ? (
            <>
              {demoEnabled ? (
                <Button loading={demoMutation.isPending} onClick={() => demoMutation.mutate()}>
                  {demoMutation.isPending ? 'Seeding demo snapshots…' : 'Load Enterprise Demo Graph'}
                </Button>
              ) : null}
              <Link to="/app/snapshots#upload" className={buttonClass('secondary', 'md')}>
                Upload a snapshot
              </Link>
            </>
          ) : (
            <Link to="/app/snapshots" className={buttonClass('secondary', 'md')}>
              View snapshots
            </Link>
          )}
        </EmptyState>
        {demoMutation.isError ? (
          <Notice tone="error">{errorMessage(demoMutation.error)}</Notice>
        ) : null}
      </div>
    );
  }

  const baseSnapshot =
    snapshots.find((snapshot) => snapshot.id === baseId) ?? snapshots[1] ?? snapshots[0];
  const compareSnapshot = snapshots.find((snapshot) => snapshot.id === compareId) ?? snapshots[0];

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Snapshot drift"
        title="Drift analysis"
        description="Compare any two snapshots in this workspace. Every new finding is paired with the added edges on its proof path, and every resolved finding with the edge that was removed."
      />

      <section className="panel p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
          <SnapshotPicker
            label="Base snapshot (before)"
            tone="base"
            value={baseSnapshot.id}
            snapshots={snapshots}
            onChange={handleBaseChange}
          />
          <div className="flex items-center justify-center lg:pt-[22px]">
            <button
              type="button"
              onClick={handleSwap}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-line bg-raised px-3 font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-600 transition-colors hover:border-line-strong hover:bg-mist hover:text-ink-950"
              title="Swap base and compare snapshots"
              aria-label="Swap base and compare snapshots"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
              Swap
            </button>
          </div>
          <SnapshotPicker
            label="Compare snapshot (after)"
            tone="compare"
            value={compareSnapshot.id}
            snapshots={snapshots}
            onChange={handleCompareChange}
          />
        </div>
        {baseSnapshot.id === compareSnapshot.id ? (
          <Notice tone="warning" className="mt-3.5">
            Choose two different snapshots to see drift. Use the swap button or pick another snapshot
            above.
          </Notice>
        ) : null}
      </section>

      {bothSelected ? (
        driftQuery.isLoading ? (
          <LoadingBlock
            label={`Comparing ${baseSnapshot.label} with ${compareSnapshot.label}…`}
            className="min-h-[320px]"
          />
        ) : driftQuery.isError || !driftQuery.data ? (
          <ErrorBlock
            title="Could not compute drift"
            message={errorMessage(driftQuery.error)}
            onRetry={() => void driftQuery.refetch()}
          />
        ) : (
          <DriftResults
            key={`${baseSnapshot.id}:${compareSnapshot.id}`}
            report={driftQuery.data}
            onOpenCompare={() => {
              selectSnapshot(compareSnapshot.id);
              navigate('/app/graph');
            }}
            onInspectEdge={(edge) => {
              selectSnapshot(compareSnapshot.id);
              navigate(`/app/graph?node=${encodeURIComponent(edge.target)}`);
            }}
          />
        )
      ) : null}
    </div>
  );
}
