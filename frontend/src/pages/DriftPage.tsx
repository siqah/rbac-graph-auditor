import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
      <span className="mb-1.5 flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-400">
        <span
          className={cn(
            'h-1.5 w-1.5 rounded-[1px]',
            tone === 'base' ? 'bg-ink-400' : 'bg-accent-600',
          )}
          aria-hidden="true"
        />
        {label}
      </span>
      <div className="relative">
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-11 w-full cursor-pointer appearance-none truncate rounded border border-line bg-paper pl-3.5 pr-9 font-mono text-[11.5px] font-medium text-ink-900 outline-none transition-colors hover:border-line-strong focus:border-accent-600 focus-visible:ring-2 focus-visible:ring-accent-600/30"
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
        <span className="mt-1.5 block text-[11px] text-ink-400">
          Captured {formatDateShort(selected.createdAt)} · {timeAgo(selected.createdAt)} · {selected.source === 'demo' ? 'demo dataset' : selected.source.replace('upload_', '').toUpperCase() + ' upload'}
        </span>
      ) : null}
    </label>
  );
}

function DeltaTile({
  label,
  value,
  sub,
  footer,
}: {
  label: string;
  value: string;
  sub: string;
  footer?: string;
}) {
  return (
    <div className="min-w-0 bg-paper p-5">
      <div className="font-mono text-[9.5px] font-medium uppercase tracking-[0.14em] text-ink-400">{label}</div>
      <div className="mt-2.5 text-[32px] font-semibold leading-none tracking-[-0.03em] text-ink-950">
        {value}
      </div>
      <div className="mt-3 text-[12.5px] leading-relaxed text-ink-600">{sub}</div>
      {footer ? <div className="mt-2 font-mono text-[10.5px] text-ink-400">{footer}</div> : null}
    </div>
  );
}

function EdgeTypePill({ type }: { type: DriftEdge['edgeType'] }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-line bg-canvas px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-700">
      {type}
      <span className="font-sans text-[10px] normal-case tracking-normal text-ink-400">{edgeTypeLabel(type)}</span>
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
    <div className="rounded border border-line bg-paper p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]">
            <span
              className={cn(
                'inline-flex shrink-0 items-center rounded-sm px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.08em]',
                positive ? 'bg-ink-950 text-paper' : 'border border-line-strong bg-canvas text-ink-700',
              )}
            >
              {positive ? '+ Added' : '− Removed'}
            </span>
            <span className="font-medium text-ink-950">{edge.sourceLabel}</span>
            <span className="text-[11px] text-ink-400" aria-hidden="true">
              →
            </span>
            <span className="font-medium text-ink-950">{edge.targetLabel}</span>
          </div>
          <div className="mt-1.5 break-all font-mono text-[10.5px] text-ink-400">
            {edge.source} → {edge.target}
          </div>
        </div>
        <EdgeTypePill type={edge.edgeType} />
      </div>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-[11.5px]">
        <span className="text-ink-500">
          {triggered > 0 ? (
            <>
              Sits on the proof path of{' '}
              <span className="font-mono font-semibold text-ink-950">{triggered}</span>{' '}
              {activeFindingsLabel}
            </>
          ) : (
            `No ${positive ? 'new' : 'resolved'} findings depend on this edge`
          )}
        </span>
        <span className="font-mono text-[10px] text-ink-400">triggering edge</span>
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
        'relative overflow-hidden rounded border transition-colors',
        open
          ? 'border-line-strong bg-raised'
          : positive
            ? 'border-line bg-paper hover:border-line-strong'
            : 'border-line bg-paper hover:border-line-strong',
      )}
    >
      <span
        className="absolute inset-y-0 left-0 w-[3px]"
        style={{ backgroundColor: positive ? severity.color : '#B8B2A4' }}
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
              <span className="inline-flex items-center rounded-sm border border-line-strong bg-canvas px-2 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.08em] text-ink-700">
                Resolved
              </span>
            ) : null}
          </div>
          <div className="mt-2 text-[13px] font-medium leading-snug tracking-[-0.005em] text-ink-950">
            {finding.title}
          </div>
          <div className="mt-1 font-mono text-[10.5px] text-ink-400">
            {finding.sourceExternalId}
            {finding.targetExternalId ? ` → ${finding.targetExternalId}` : ''} · {pluralize(finding.path.edges.length, 'edge')}
          </div>
          {triggeringEdges.length > 0 ? (
            <div className="mt-2.5 space-y-1.5">
              <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-ink-400">
                {positive ? 'Triggered by added edge' : 'Resolved by removed edge'}
                {triggeringEdges.length > 1 ? 's' : ''}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {triggeringEdges.map((edge) => (
                  <span
                    key={edgeKey(edge)}
                    className="inline-flex max-w-full flex-wrap items-center gap-x-1 rounded-sm border border-line bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-ink-700"
                  >
                    <span className="break-all text-ink-900">{edge.sourceLabel}</span>
                    <span className="text-accent-700">—[{edge.edgeType}]→</span>
                    <span className="break-all text-ink-900">{edge.targetLabel}</span>
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border border-line bg-canvas font-mono text-[12px] leading-none text-ink-500">
          {open ? '−' : '+'}
        </span>
      </button>

      {open ? (
        <div className="border-t border-line px-4 py-4">
          <p className="mb-3 text-[12.5px] leading-relaxed text-ink-500">{finding.description}</p>
          <PathView finding={finding} emphasizedEdges={emphasized} />
        </div>
      ) : null}
    </div>
  );
}

function riskHeadline(summary: DriftSummary): { tone: 'severe' | 'neutral' | 'reduced' | 'info'; title: string; body: string } {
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
    if (summary.newCycleCount > 0) pieces[pieces.length - 1] += `, ${summary.newCycleCount} new ${summary.newCycleCount === 1 ? 'cycle' : 'cycles'}`;
    if (summary.newShadowAdminCount > 0) pieces[pieces.length - 1] += `, ${summary.newShadowAdminCount} new shadow ${summary.newShadowAdminCount === 1 ? 'admin' : 'admins'}`;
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
  const [showAllNew, setShowAllNew] = useState(false);
  const visibleNew = showAllNew ? newFindings : newFindings.slice(0, 6);
  const resolvedDefaultOpen = resolvedFindings.length <= 3;

  return (
    <div className="space-y-5">
      {/* Headline verdict */}
      <section
        className={cn(
          'panel px-5 py-5 sm:px-6',
          headline.tone === 'severe' && 'border-l-[3px] border-l-ink-950',
          headline.tone === 'reduced' && 'border-l-[3px] border-l-ink-500',
        )}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="eyebrow">Drift verdict</div>
            <h2 className="mt-1.5 text-[19px] font-semibold tracking-[-0.025em] text-ink-950 sm:text-[22px]">
              {headline.title}
            </h2>
            <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-ink-600">{headline.body}</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-canvas px-2.5 py-1 font-mono text-[10.5px] text-ink-800">
              <span className="font-semibold text-ink-950">+{addedEdges.length}</span> added
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-canvas px-2.5 py-1 font-mono text-[10.5px] text-ink-800">
              <span className="font-semibold text-ink-950">−{removedEdges.length}</span> removed
            </span>
          </div>
        </div>
      </section>

      {/* Delta ledger */}
      <div className="grid gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-2 xl:grid-cols-4">
        <DeltaTile
          label="New findings"
          value={`+${summary.newFindingCount}`}
          sub={`${summary.newEscalationPathCount} escalation ${pluralize(summary.newEscalationPathCount, 'path')} · ${summary.newCycleCount} cycles · ${summary.newShadowAdminCount} shadow admins`}
          footer={`${summary.persistingFindingCount} findings persist across both snapshots`}
        />
        <DeltaTile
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
          label="Edges added / removed"
          value={`+${summary.addedEdgeCount} / −${summary.removedEdgeCount}`}
          sub={`${summary.addedNodeCount} added, ${summary.removedNodeCount} removed and ${summary.changedNodeCount} changed nodes`}
          footer={`${base.totalNodes} → ${compare.totalNodes} nodes · ${base.totalEdges} → ${compare.totalEdges} edges`}
        />
      </div>

      {/* Ledger strip */}
      <div className="panel flex flex-wrap items-center gap-x-7 gap-y-2 px-4 py-3 text-[12px] text-ink-500 sm:px-5">
        <span>
          <span className="text-ink-400">Persisting findings</span>{' '}
          <span className="font-mono text-ink-900">{summary.persistingFindingCount}</span>
        </span>
        <span>
          <span className="text-ink-400">New critical findings</span>{' '}
          <span className="font-mono font-medium text-ink-950">+{summary.newCriticalFindingCount}</span>
        </span>
        <span>
          <span className="text-ink-400">Resolved critical findings</span>{' '}
          <span className="font-mono text-ink-600">−{summary.resolvedCriticalFindingCount}</span>
        </span>
        <span>
          <span className="text-ink-400">Source</span>{' '}
          <SourceBadge source={compare.source} className="ml-1 align-middle" />
        </span>
        <button
          type="button"
          onClick={onOpenCompare}
          className="ml-auto inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-[12px] font-medium text-accent-700 underline decoration-accent-600/30 underline-offset-2 transition-colors hover:decoration-accent-700"
        >
          Open compare snapshot in graph
        </button>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        {/* Left: edge & node changes */}
        <div className="min-w-0 space-y-5 xl:col-span-5">
          <section className="panel p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
              <div>
                <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink-950">Edge changes</h2>
                <p className="mt-1 text-[12.5px] leading-relaxed text-ink-500">
                  What moved in the access graph — and how many drift findings each edge sits on.
                </p>
              </div>
              <span className="shrink-0 rounded-sm border border-line bg-canvas px-2 py-0.5 font-mono text-[10.5px] text-ink-600">
                {addedEdges.length + removedEdges.length} changed
              </span>
            </div>

            <div className="mt-5">
              <div className="mb-2.5 flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-700">
                Added edges
                <span className="rounded-sm border border-line bg-canvas px-1.5 py-0.2 font-mono text-[10px] text-ink-700">
                  {addedEdges.length}
                </span>
              </div>
              {addedEdges.length === 0 ? (
                <p className="rounded border border-dashed border-line px-3 py-3 text-[12.5px] text-ink-400">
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
              <div className="mb-2.5 flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-500">
                Removed edges
                <span className="rounded-sm border border-line bg-canvas px-1.5 py-0.2 font-mono text-[10px] text-ink-600">
                  {removedEdges.length}
                </span>
              </div>
              {removedEdges.length === 0 ? (
                <p className="rounded border border-dashed border-line px-3 py-3 text-[12.5px] text-ink-400">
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
            <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
              <div>
                <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink-950">Node changes</h2>
                <p className="mt-1 text-[12.5px] text-ink-500">
                  Identities, groups, roles, policies and resources present in each snapshot.
                </p>
              </div>
            </div>
            {summary.addedNodeCount + summary.removedNodeCount + summary.changedNodeCount === 0 ? (
              <div className="mt-4 border-l-2 border-ink-950 bg-canvas px-3.5 py-3 text-[12.5px] leading-relaxed text-ink-600">
                Node inventory unchanged — {base.totalNodes} nodes with identical types, labels and sensitivities in both
                snapshots.
              </div>
            ) : (
              <div className="mt-4 space-y-2">
                {report.addedNodes.map((node) => (
                  <div key={`added-${node.externalId}`} className="rounded border border-line bg-paper px-3 py-2">
                    <div className="flex items-center justify-between gap-2 text-[12.5px]">
                      <span className="font-medium text-ink-950">{node.label}</span>
                      <span className="rounded-sm bg-ink-950 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-paper">Added</span>
                    </div>
                    <div className="mt-0.5 font-mono text-[10.5px] text-ink-400">
                      {node.externalId} · {node.nodeType} · {node.sensitivity}
                    </div>
                  </div>
                ))}
                {report.removedNodes.map((node) => (
                  <div key={`removed-${node.externalId}`} className="rounded border border-line bg-paper px-3 py-2">
                    <div className="flex items-center justify-between gap-2 text-[12.5px]">
                      <span className="font-medium text-ink-950">{node.label}</span>
                      <span className="rounded-sm border border-line-strong bg-canvas px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-700">Removed</span>
                    </div>
                    <div className="mt-0.5 font-mono text-[10.5px] text-ink-400">
                      {node.externalId} · {node.nodeType} · {node.sensitivity}
                    </div>
                  </div>
                ))}
                {report.changedNodes.map((node) => (
                  <div key={`changed-${node.externalId}`} className="rounded border border-line bg-paper px-3 py-2">
                    <div className="flex items-center justify-between gap-2 text-[12.5px]">
                      <span className="font-medium text-ink-950">{node.externalId}</span>
                      <span className="rounded-sm border border-line bg-canvas px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-600">Changed</span>
                    </div>
                    <div className="mt-1 font-mono text-[10.5px] text-ink-500">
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
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
              <div>
                <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink-950">New findings</h2>
                <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-ink-500">
                  Present in <span className="text-ink-800">{compare.label}</span> but not in{' '}
                  <span className="text-ink-800">{base.label}</span>. Expand a row to see the proof path with the
                  triggering added edge highlighted.
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center rounded-sm border border-line-strong bg-canvas px-2.5 py-1 font-mono text-[10.5px] text-ink-800">
                {newFindings.length} new
              </span>
            </div>

            {newFindings.length === 0 ? (
              <div className="mt-4 border-l-2 border-ink-400 bg-canvas px-4 py-4 text-[12.5px] leading-relaxed text-ink-600">
                <span className="font-medium text-ink-950">No new findings.</span> This change did not introduce
                any new escalation paths, circular inheritance or shadow admins.
              </div>
            ) : (
              <>
                <div className="mt-4 space-y-2">
                  {visibleNew.map((item) => (
                    <DriftFindingCard key={item.finding.key} item={item} tone="new" />
                  ))}
                </div>
                {newFindings.length > 6 ? (
                  <div className="mt-4 flex justify-center">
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

          <section className="panel p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
              <div>
                <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink-950">Resolved findings</h2>
                <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-ink-500">
                  Present in <span className="text-ink-800">{base.label}</span> but no longer in{' '}
                  <span className="text-ink-800">{compare.label}</span>. The removed edge on each proof path is
                  highlighted.
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center rounded-sm border border-line-strong bg-canvas px-2.5 py-1 font-mono text-[10.5px] text-ink-800">
                {resolvedFindings.length} resolved
              </span>
            </div>

            {resolvedFindings.length === 0 ? (
              <p className="mt-4 rounded border border-dashed border-line px-4 py-4 text-[12.5px] text-ink-400">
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
      <div className="space-y-5">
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
                  {demoMutation.isPending ? 'Seeding demo snapshots…' : 'Load enterprise demo pair'}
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
              className="inline-flex h-10 items-center justify-center rounded border border-line bg-paper px-3 font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-700 transition-colors hover:border-line-strong hover:bg-mist hover:text-ink-950"
              title="Swap base and compare snapshots"
              aria-label="Swap base and compare snapshots"
            >
              ⇄ Swap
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
