import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  GitBranch,
  GitCompareArrows,
  Minus,
  Network,
  Plus,
  ShieldCheck,
  Sparkles,
  Upload,
  type LucideIcon,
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
import { SEVERITY_META, edgeTripleKey, edgeTypeLabel } from '../lib/presentation';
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
      <span className="mb-1.5 flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-slate-500">
        <span
          className={cn(
            'h-1.5 w-1.5 rounded-full',
            tone === 'base' ? 'bg-slate-400' : 'bg-accent-300',
          )}
          aria-hidden="true"
        />
        {label}
      </span>
      <div className="relative">
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-11 w-full cursor-pointer appearance-none truncate rounded-xl border border-white/10 bg-ink-900/80 pl-3.5 pr-9 text-[13px] font-medium text-slate-100 outline-none transition hover:border-white/20 focus:border-accent-400/60 focus:ring-2 focus:ring-accent-400/20"
        >
          {snapshots.map((snapshot) => (
            <option key={snapshot.id} value={snapshot.id}>
              {snapshot.label} · {snapshot.totalNodes}n / {snapshot.totalEdges}e
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
          aria-hidden="true"
        />
      </div>
      {selected ? (
        <span className="mt-1.5 block text-[11px] text-slate-500">
          Captured {formatDateShort(selected.createdAt)} · {timeAgo(selected.createdAt)} · {selected.source === 'demo' ? 'demo dataset' : selected.source.replace('upload_', '').toUpperCase() + ' upload'}
        </span>
      ) : null}
    </label>
  );
}

function DeltaTile({
  icon: Icon,
  accent,
  label,
  value,
  sub,
  footer,
}: {
  icon: LucideIcon;
  accent: string;
  label: string;
  value: string;
  sub: string;
  footer?: string;
}) {
  return (
    <div className="panel relative overflow-hidden p-5">
      <div
        className="pointer-events-none absolute -right-10 -top-12 h-32 w-32 rounded-full blur-2xl"
        style={{ backgroundColor: `${accent}1c` }}
        aria-hidden="true"
      />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-slate-400">{label}</div>
          <div className="mt-2.5 text-[32px] font-semibold leading-none tracking-tight" style={{ color: accent }}>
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
      {footer ? <div className="relative mt-2 font-mono text-[10.5px] text-slate-500">{footer}</div> : null}
    </div>
  );
}

function EdgeTypePill({ type }: { type: DriftEdge['edgeType'] }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-wider text-slate-300">
      {type}
      <span className="font-sans text-[10px] normal-case tracking-normal text-slate-500">{edgeTypeLabel(type)}</span>
    </span>
  );
}

function EdgeChangeRow({
  edge,
  tone,
  triggered,
  activeFindingsLabel,
}: {
  edge: DriftEdge;
  tone: 'added' | 'removed';
  triggered: number;
  activeFindingsLabel: string;
}) {
  const positive = tone === 'added';
  return (
    <div
      className={cn(
        'rounded-xl border p-3',
        positive
          ? 'border-emerald-400/15 bg-emerald-500/[0.035]'
          : 'border-rose-400/15 bg-rose-500/[0.035]',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]">
            <span
              className={cn(
                'inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-wider',
                positive ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300',
              )}
            >
              {positive ? <Plus className="h-2.5 w-2.5" aria-hidden="true" /> : <Minus className="h-2.5 w-2.5" aria-hidden="true" />}
              {positive ? 'Added' : 'Removed'}
            </span>
            <span className="font-medium text-slate-100">{edge.sourceLabel}</span>
            <ArrowRight className="h-3 w-3 shrink-0 text-slate-500" aria-hidden="true" />
            <span className="font-medium text-slate-100">{edge.targetLabel}</span>
          </div>
          <div className="mt-1.5 break-all font-mono text-[10.5px] text-slate-500">
            {edge.source} → {edge.target}
          </div>
        </div>
        <EdgeTypePill type={edge.edgeType} />
      </div>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.05] pt-2 text-[11.5px]">
        <span className="text-slate-500">
          {triggered > 0 ? (
            <>
              Sits on the proof path of{' '}
              <span className={cn('font-mono font-medium', positive ? 'text-emerald-200' : 'text-rose-200')}>
                {triggered}
              </span>{' '}
              {activeFindingsLabel}
            </>
          ) : (
            `No ${positive ? 'new' : 'resolved'} findings depend on this edge`
          )}
        </span>
        <span className="font-mono text-[10px] text-slate-600">triggering edge</span>
      </div>
    </div>
  );
}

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

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-xl border transition',
        positive
          ? open
            ? 'border-rose-400/30 bg-rose-500/[0.04]'
            : 'border-white/[0.07] bg-white/[0.02] hover:border-white/[0.14]'
          : open
            ? 'border-emerald-400/30 bg-emerald-500/[0.04]'
            : 'border-emerald-400/15 bg-emerald-500/[0.025] hover:border-emerald-400/30',
      )}
    >
      <span
        className="absolute inset-y-3 left-0 w-[3px] rounded-r-full"
        style={{ backgroundColor: positive ? severity.color : '#34d399' }}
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
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-emerald-300">
                Resolved
              </span>
            ) : null}
          </div>
          <div className="mt-2 text-[13px] font-medium leading-snug text-slate-100">{finding.title}</div>
          <div className="mt-1 font-mono text-[10.5px] text-slate-500">
            {finding.sourceExternalId}
            {finding.targetExternalId ? ` → ${finding.targetExternalId}` : ''} · {pluralize(finding.path.edges.length, 'edge')}
          </div>
          {triggeringEdges.length > 0 ? (
            <div className="mt-2.5 space-y-1.5">
              <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-slate-500">
                {positive ? 'Triggered by added edge' : 'Resolved by removed edge'}
                {triggeringEdges.length > 1 ? 's' : ''}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {triggeringEdges.map((edge) => (
                  <span
                    key={edgeKey(edge)}
                    className={cn(
                      'inline-flex max-w-full flex-wrap items-center gap-x-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px]',
                      positive
                        ? 'border-emerald-400/20 bg-emerald-500/[0.07] text-emerald-100'
                        : 'border-rose-400/20 bg-rose-500/[0.07] text-rose-100',
                    )}
                  >
                    <span className="break-all">{edge.sourceLabel}</span>
                    <span className="opacity-70">—[{edge.edgeType}]→</span>
                    <span className="break-all">{edge.targetLabel}</span>
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.03] text-slate-400">
          {open ? <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
        </span>
      </button>

      {open ? (
        <div className="border-t border-white/[0.06] px-4 py-4">
          <p className="mb-3 text-[12.5px] leading-relaxed text-slate-400">{finding.description}</p>
          <PathView finding={finding} emphasizedEdges={emphasized} />
        </div>
      ) : null}
    </div>
  );
}

function riskHeadline(summary: DriftSummary): { tone: 'rose' | 'amber' | 'emerald' | 'info'; title: string; body: string } {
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
      `${summary.addedEdgeCount} added ${pluralize(summary.addedEdgeCount, 'edge')} introduced ${newTotal} new ${pluralize(newTotal, 'finding')}`,
    );
    pieces.push(`(${newBreakdown.join(' / ')} escalation paths`);
    if (summary.newCycleCount > 0) pieces[pieces.length - 1] += `, ${summary.newCycleCount} new ${summary.newCycleCount === 1 ? 'cycle' : 'cycles'}`;
    if (summary.newShadowAdminCount > 0) pieces[pieces.length - 1] += `, ${summary.newShadowAdminCount} new shadow ${summary.newShadowAdminCount === 1 ? 'admin' : 'admins'}`;
    pieces[pieces.length - 1] += ')';
    if (summary.resolvedFindingCount > 0) {
      pieces.push(`while ${summary.resolvedFindingCount} ${pluralize(summary.resolvedFindingCount, 'finding')} resolved`);
    }
    return {
      tone: severe ? 'rose' : 'amber',
      title: severe ? 'Risk increased between these snapshots' : 'New exposure appeared between these snapshots',
      body: `${pieces.join(' ')}.`,
    };
  }
  if (summary.resolvedFindingCount > 0) {
    return {
      tone: 'emerald',
      title: 'Risk reduced — no new findings introduced',
      body: `${summary.removedEdgeCount} removed ${pluralize(summary.removedEdgeCount, 'edge')} resolved ${summary.resolvedFindingCount} ${pluralize(summary.resolvedFindingCount, 'finding')} (${summary.resolvedEscalationPathCount} paths, ${summary.resolvedCycleCount} cycles, ${summary.resolvedShadowAdminCount} shadow admins), and the change introduced nothing new.`,
    };
  }
  if (
    summary.addedEdgeCount + summary.removedEdgeCount + summary.addedNodeCount + summary.removedNodeCount + summary.changedNodeCount >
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

const BANNER_TONE: Record<'rose' | 'amber' | 'emerald' | 'info', { box: string; icon: string; title: string }> = {
  rose: {
    box: 'border-rose-400/25 bg-gradient-to-r from-rose-500/[0.10] via-rose-500/[0.04] to-transparent',
    icon: 'border-rose-400/25 bg-rose-500/10 text-rose-300',
    title: 'text-rose-100',
  },
  amber: {
    box: 'border-amber-400/25 bg-gradient-to-r from-amber-500/[0.10] via-amber-500/[0.04] to-transparent',
    icon: 'border-amber-400/25 bg-amber-500/10 text-amber-300',
    title: 'text-amber-100',
  },
  emerald: {
    box: 'border-emerald-400/25 bg-gradient-to-r from-emerald-500/[0.10] via-emerald-500/[0.04] to-transparent',
    icon: 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300',
    title: 'text-emerald-100',
  },
  info: {
    box: 'border-cyan-400/20 bg-gradient-to-r from-cyan-500/[0.08] via-cyan-500/[0.03] to-transparent',
    icon: 'border-cyan-400/25 bg-cyan-500/10 text-cyan-300',
    title: 'text-cyan-50',
  },
};

/* -------------------------------------------------------------------------- */
/* Results                                                                    */
/* -------------------------------------------------------------------------- */

function DriftResults({
  report,
  onOpenCompare,
}: {
  report: DriftReport;
  onOpenCompare: () => void;
}) {
  const { base, compare, summary, addedEdges, removedEdges, newFindings, resolvedFindings } = report;
  const headline = riskHeadline(summary);
  const tone = BANNER_TONE[headline.tone];
  const [showAllNew, setShowAllNew] = useState(false);
  const visibleNew = showAllNew ? newFindings : newFindings.slice(0, 6);
  const resolvedDefaultOpen = resolvedFindings.length <= 3;

  return (
    <div className="space-y-5">
      {/* Headline banner */}
      <section className={cn('relative overflow-hidden rounded-2xl border px-5 py-5 sm:px-6', tone.box)}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3.5">
            <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border', tone.icon)}>
              {headline.tone === 'emerald' ? (
                <ShieldCheck className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : headline.tone === 'info' ? (
                <GitCompareArrows className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : (
                <CircleAlert className="h-[18px] w-[18px]" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0">
              <div className="eyebrow text-slate-400">Drift verdict</div>
              <h2 className={cn('mt-1 text-[18px] font-semibold tracking-tight sm:text-xl', tone.title)}>
                {headline.title}
              </h2>
              <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-slate-300/90">{headline.body}</p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] text-emerald-200">
              <Plus className="h-3 w-3" aria-hidden="true" />
              {addedEdges.length} added
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/25 bg-rose-500/10 px-2.5 py-1 font-mono text-[11px] text-rose-200">
              <Minus className="h-3 w-3" aria-hidden="true" />
              {removedEdges.length} removed
            </span>
          </div>
        </div>
      </section>

      {/* Delta tiles */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <DeltaTile
          icon={CircleAlert}
          accent={summary.newFindingCount > 0 ? '#fb7185' : '#94a3b8'}
          label="New findings"
          value={`+${summary.newFindingCount}`}
          sub={`${summary.newEscalationPathCount} escalation ${pluralize(summary.newEscalationPathCount, 'path')} · ${summary.newCycleCount} cycles · ${summary.newShadowAdminCount} shadow admins`}
          footer={`${summary.persistingFindingCount} findings persist across both snapshots`}
        />
        <DeltaTile
          icon={GitBranch}
          accent={summary.newCriticalEscalationPathCount > 0 ? '#fb923c' : '#94a3b8'}
          label="New critical escalation paths"
          value={`+${summary.newCriticalEscalationPathCount}`}
          sub={`${summary.newHighEscalationPathCount} new high escalation ${pluralize(summary.newHighEscalationPathCount, 'path')} · ${summary.newCycleCount} new ${pluralize(summary.newCycleCount, 'cycle')} · ${summary.newShadowAdminCount} new shadow ${pluralize(summary.newShadowAdminCount, 'admin')}`}
          footer={
            summary.addedEdgeCount > 0
              ? `Introduced by ${pluralize(summary.addedEdgeCount, 'added edge')}`
              : 'No edges were added'
          }
        />
        <DeltaTile
          icon={ShieldCheck}
          accent={summary.resolvedFindingCount > 0 ? '#34d399' : '#94a3b8'}
          label="Resolved findings"
          value={summary.resolvedFindingCount > 0 ? `−${summary.resolvedFindingCount}` : '0'}
          sub={`${summary.resolvedEscalationPathCount} paths · ${summary.resolvedCycleCount} cycles · ${summary.resolvedShadowAdminCount} shadow admins`}
          footer={
            summary.removedEdgeCount > 0
              ? `Cleared by ${pluralize(summary.removedEdgeCount, 'removed edge')}`
              : 'No edges were removed'
          }
        />
        <DeltaTile
          icon={GitCompareArrows}
          accent="#22d3ee"
          label="Edges added / removed"
          value={`+${summary.addedEdgeCount} / −${summary.removedEdgeCount}`}
          sub={`${summary.addedNodeCount} added, ${summary.removedNodeCount} removed and ${summary.changedNodeCount} changed nodes`}
          footer={`${base.totalNodes} → ${compare.totalNodes} nodes · ${base.totalEdges} → ${compare.totalEdges} edges`}
        />
      </div>

      {/* Ledger strip */}
      <div className="panel flex flex-wrap items-center gap-x-7 gap-y-2 px-4 py-3 text-[12px] text-slate-400 sm:px-5">
        <span>
          <span className="text-slate-500">Persisting findings</span>{' '}
          <span className="font-mono text-slate-100">{summary.persistingFindingCount}</span>
        </span>
        <span>
          <span className="text-slate-500">New critical findings</span>{' '}
          <span className="font-mono text-rose-200">+{summary.newCriticalFindingCount}</span>
        </span>
        <span>
          <span className="text-slate-500">Resolved critical findings</span>{' '}
          <span className="font-mono text-emerald-200">−{summary.resolvedCriticalFindingCount}</span>
        </span>
        <span>
          <span className="text-slate-500">Source</span>{' '}
          <SourceBadge source={compare.source} className="ml-1 align-middle" />
        </span>
        <button
          type="button"
          onClick={onOpenCompare}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] font-medium text-accent-300 transition hover:bg-accent-400/10 hover:text-accent-200"
        >
          <Network className="h-3.5 w-3.5" aria-hidden="true" />
          Open compare snapshot in graph
        </button>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        {/* Left: edge & node changes */}
        <div className="min-w-0 space-y-5 xl:col-span-5">
          <section className="panel p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold tracking-tight text-white">Edge changes</h2>
                <p className="mt-1 text-[12.5px] leading-relaxed text-slate-500">
                  What moved in the access graph — and how many drift findings each edge sits on.
                </p>
              </div>
              <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[10.5px] text-slate-400">
                {addedEdges.length + removedEdges.length} changed
              </span>
            </div>

            <div className="mt-5">
              <div className="mb-2.5 flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-emerald-300/90">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Added edges
                <span className="rounded-full border border-emerald-400/20 bg-emerald-500/10 px-1.5 py-0.2 text-[10px] text-emerald-200">
                  {addedEdges.length}
                </span>
              </div>
              {addedEdges.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/[0.07] px-3 py-3 text-[12.5px] text-slate-500">
                  No edges were added in the compare snapshot.
                </p>
              ) : (
                <div className="space-y-2">
                  {addedEdges.map((edge) => (
                    <EdgeChangeRow
                      key={edgeKey(edge)}
                      edge={edge}
                      tone="added"
                      triggered={countTriggered(newFindings, edge)}
                      activeFindingsLabel={pluralize(countTriggered(newFindings, edge), 'new finding')}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="mt-6">
              <div className="mb-2.5 flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-rose-300/90">
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                Removed edges
                <span className="rounded-full border border-rose-400/20 bg-rose-500/10 px-1.5 py-0.2 text-[10px] text-rose-200">
                  {removedEdges.length}
                </span>
              </div>
              {removedEdges.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/[0.07] px-3 py-3 text-[12.5px] text-slate-500">
                  No edges were removed in the compare snapshot.
                </p>
              ) : (
                <div className="space-y-2">
                  {removedEdges.map((edge) => (
                    <EdgeChangeRow
                      key={edgeKey(edge)}
                      edge={edge}
                      tone="removed"
                      triggered={countTriggered(resolvedFindings, edge)}
                      activeFindingsLabel={pluralize(countTriggered(resolvedFindings, edge), 'resolved finding')}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="panel p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold tracking-tight text-white">Node changes</h2>
                <p className="mt-1 text-[12.5px] text-slate-500">
                  Identities, groups, roles, policies and resources present in each snapshot.
                </p>
              </div>
            </div>
            {summary.addedNodeCount + summary.removedNodeCount + summary.changedNodeCount === 0 ? (
              <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-white/[0.05] bg-white/[0.02] px-3.5 py-3 text-[12.5px] text-slate-400">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-300/80" aria-hidden="true" />
                Node inventory unchanged — {base.totalNodes} nodes with identical types, labels and sensitivities in both
                snapshots.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {report.addedNodes.map((node) => (
                  <div key={`added-${node.externalId}`} className="rounded-xl border border-emerald-400/15 bg-emerald-500/[0.035] px-3 py-2">
                    <div className="flex items-center justify-between gap-2 text-[12.5px]">
                      <span className="font-medium text-slate-100">{node.label}</span>
                      <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-emerald-300">Added</span>
                    </div>
                    <div className="mt-0.5 font-mono text-[10.5px] text-slate-500">
                      {node.externalId} · {node.nodeType} · {node.sensitivity}
                    </div>
                  </div>
                ))}
                {report.removedNodes.map((node) => (
                  <div key={`removed-${node.externalId}`} className="rounded-xl border border-rose-400/15 bg-rose-500/[0.035] px-3 py-2">
                    <div className="flex items-center justify-between gap-2 text-[12.5px]">
                      <span className="font-medium text-slate-100">{node.label}</span>
                      <span className="rounded-md bg-rose-500/15 px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-rose-300">Removed</span>
                    </div>
                    <div className="mt-0.5 font-mono text-[10.5px] text-slate-500">
                      {node.externalId} · {node.nodeType} · {node.sensitivity}
                    </div>
                  </div>
                ))}
                {report.changedNodes.map((node) => (
                  <div key={`changed-${node.externalId}`} className="rounded-xl border border-amber-400/15 bg-amber-500/[0.035] px-3 py-2">
                    <div className="flex items-center justify-between gap-2 text-[12.5px]">
                      <span className="font-medium text-slate-100">{node.externalId}</span>
                      <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-amber-300">Changed</span>
                    </div>
                    <div className="mt-1 font-mono text-[10.5px] text-slate-400">
                      {node.beforeLabel} ({node.beforeNodeType}, {node.beforeSensitivity}) → {node.afterLabel} ({node.afterNodeType}, {node.afterSensitivity})
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right: new & resolved findings */}
        <div className="min-w-0 space-y-5 xl:col-span-7">
          <section className="panel p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold tracking-tight text-white">New findings</h2>
                <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-slate-500">
                  Present in <span className="text-slate-300">{compare.label}</span> but not in{' '}
                  <span className="text-slate-300">{base.label}</span>. Expand a row to see the proof path with the
                  triggering added edge highlighted.
                </p>
              </div>
              <span
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px]',
                  newFindings.length > 0
                    ? 'border-rose-400/25 bg-rose-500/10 text-rose-200'
                    : 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200',
                )}
              >
                {newFindings.length} new
              </span>
            </div>

            {newFindings.length === 0 ? (
              <div className="mt-4 flex items-start gap-3 rounded-xl border border-emerald-400/15 bg-emerald-500/[0.04] px-4 py-4">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
                <div className="text-[12.5px] leading-relaxed text-slate-300">
                  <span className="font-medium text-emerald-200">No new findings.</span> This change did not introduce
                  any new escalation paths, circular inheritance or shadow admins.
                </div>
              </div>
            ) : (
              <>
                <div className="mt-4 space-y-2">
                  {visibleNew.map((item) => (
                    <DriftFindingCard key={item.finding.key} item={item} tone="new" />
                  ))}
                </div>
                {newFindings.length > 6 ? (
                  <div className="mt-3 flex justify-center">
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={showAllNew ? ChevronUp : ChevronDown}
                      onClick={() => setShowAllNew((value) => !value)}
                    >
                      {showAllNew ? 'Show fewer' : `Show all ${newFindings.length} new findings`}
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </section>

          <section className="panel p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold tracking-tight text-white">Resolved findings</h2>
                <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-slate-500">
                  Present in <span className="text-slate-300">{base.label}</span> but no longer in{' '}
                  <span className="text-slate-300">{compare.label}</span>. The removed edge on each proof path is
                  highlighted.
                </p>
              </div>
              <span
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px]',
                  resolvedFindings.length > 0
                    ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200'
                    : 'border-white/[0.08] bg-white/[0.03] text-slate-400',
                )}
              >
                {resolvedFindings.length} resolved
              </span>
            </div>

            {resolvedFindings.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-white/[0.07] px-4 py-4 text-[12.5px] text-slate-500">
                Nothing was resolved by this change — every finding in the base snapshot still exists in the compare
                snapshot.
              </p>
            ) : (
              <div className="mt-4 space-y-2">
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
  const {
    workspace,
    snapshots,
    snapshotsLoading,
    snapshotsError,
    refetchSnapshots,
    selectedSnapshotId,
    selectSnapshot,
  } = useShell();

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
      <div className="space-y-5">
        <PageHeader eyebrow="Snapshot drift" title="Drift analysis" description="Loading snapshots…" />
        <LoadingBlock label="Loading snapshots…" />
      </div>
    );
  }

  if (snapshotsError && snapshots.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader eyebrow="Snapshot drift" title="Drift analysis" />
        <ErrorBlock message={snapshotsError} onRetry={refetchSnapshots} />
      </div>
    );
  }

  if (snapshots.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="Snapshot drift"
          title="Drift analysis"
          description="Compare two snapshots to see which edges changed, which findings appeared and which were resolved."
        />
        <NoSnapshots
          title="Drift needs two snapshots"
          description="This workspace has no snapshots yet. Load the 60-node enterprise demo to get a baseline and a post-change snapshot, or upload two exports of your own."
        />
      </div>
    );
  }

  if (snapshots.length < 2) {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="Snapshot drift"
          title="Drift analysis"
          description="Compare two snapshots to see which edges changed, which findings appeared and which were resolved."
        />
        <EmptyState
          icon={GitCompareArrows}
          title="Drift needs two snapshots"
          description={`This workspace has ${pluralize(snapshots.length, 'snapshot')}. Add the enterprise demo pair — a baseline and a post-change snapshot — or upload another export to compare against ${snapshots[0].label}.`}
        >
          <Button icon={Sparkles} loading={demoMutation.isPending} onClick={() => demoMutation.mutate()}>
            {demoMutation.isPending ? 'Seeding demo snapshots…' : 'Load enterprise demo pair'}
          </Button>
          <Link to="/app/snapshots#upload" className={buttonClass('secondary', 'md')}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            Upload a snapshot
          </Link>
        </EmptyState>
        {demoMutation.isError ? (
          <Notice tone="error">{errorMessage(demoMutation.error)}</Notice>
        ) : null}
      </div>
    );
  }

  const baseSnapshot = snapshots.find((snapshot) => snapshot.id === baseId) ?? snapshots[1] ?? snapshots[0];
  const compareSnapshot = snapshots.find((snapshot) => snapshot.id === compareId) ?? snapshots[0];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Snapshot drift"
        title="Drift analysis"
        description="Compare any two snapshots in this workspace. Every new finding is paired with the added edges on its proof path, and every resolved finding with the edge that was removed."
      />

      <section className="panel p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <SnapshotPicker
            label="Base snapshot (before)"
            tone="base"
            value={baseSnapshot.id}
            snapshots={snapshots}
            onChange={handleBaseChange}
          />
          <div className="flex items-center justify-center lg:pt-5">
            <button
              type="button"
              onClick={handleSwap}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-slate-300 transition hover:border-accent-400/40 hover:bg-accent-400/10 hover:text-accent-200"
              title="Swap base and compare snapshots"
              aria-label="Swap base and compare snapshots"
            >
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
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
          <Notice tone="warning" className="mt-4">
            Choose two different snapshots to see drift. Use the swap button or pick another snapshot above.
          </Notice>
        ) : null}
      </section>

      {bothSelected ? (
        driftQuery.isLoading ? (
          <LoadingBlock label={`Comparing ${baseSnapshot.label} with ${compareSnapshot.label}…`} className="min-h-[320px]" />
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
          />
        )
      ) : null}
    </div>
  );
}
