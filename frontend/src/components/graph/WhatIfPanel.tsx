import {
  Activity,
  ArrowRight,
  CircleAlert,
  CircleCheck,
  FlaskConical,
  Info,
  RotateCcw,
  Scissors,
  type LucideIcon,
} from 'lucide-react';
import type {
  BlastRadiusChange,
  Finding,
  GraphEdge,
  GraphNode,
  SimulationResponse,
} from '../../lib/types';
import { cn, pluralize } from '../../lib/utils';
import { FindingListItem } from '../FindingListItem';
import { Notice, Spinner } from '../ui';

function signed(value: number): string {
  if (value > 0) return `+${value}`;
  if (value < 0) return `−${Math.abs(value)}`;
  return '0';
}

function deltaTone(delta: number): string {
  if (delta < 0) return 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300';
  if (delta > 0) return 'border-rose-400/25 bg-rose-500/10 text-rose-300';
  return 'border-white/[0.07] bg-white/[0.03] text-slate-400';
}

function DeltaTile({ label, before, after }: { label: string; before: number; after: number }) {
  const delta = after - before;
  return (
    <div className="min-w-0 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
      <div className="flex items-center justify-between gap-1.5">
        <span className="truncate font-mono text-[9.5px] uppercase tracking-[0.12em] text-slate-500">
          {label}
        </span>
        <span
          className={cn(
            'shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[9.5px] font-medium leading-none',
            deltaTone(delta),
          )}
        >
          {signed(delta)}
        </span>
      </div>
      <div className="mt-1.5 flex items-baseline gap-1.5 font-mono">
        <span className="text-[12.5px] text-slate-500">{before}</span>
        <ArrowRight className="h-3 w-3 self-center text-slate-600" aria-hidden="true" />
        <span className="text-[17px] font-semibold leading-none text-white">{after}</span>
      </div>
    </div>
  );
}

function SectionHeading({
  icon: Icon,
  title,
  count,
  iconClass,
}: {
  icon: LucideIcon;
  title: string;
  count: number;
  iconClass: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <Icon className={cn('h-3.5 w-3.5 shrink-0', iconClass)} aria-hidden="true" />
      <h3 className="text-[12.5px] font-semibold tracking-tight text-slate-100">{title}</h3>
      <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9.5px] leading-none text-slate-400">
        {count}
      </span>
    </div>
  );
}

function BlastChangeRow({
  change,
  onSelectNode,
}: {
  change: BlastRadiusChange;
  onSelectNode: (externalId: string) => void;
}) {
  return (
    <div className="rounded-lg border border-white/[0.055] bg-white/[0.02] px-2.5 py-2">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onSelectNode(change.externalId)}
          title={`Inspect ${change.label} in the graph`}
          className="min-w-0 truncate text-left text-[12px] font-medium text-slate-100 transition hover:text-accent-200"
        >
          {change.label}
        </button>
        <div className="flex shrink-0 items-center gap-1">
          {change.deltaCriticalResources !== 0 ? (
            <span
              className={cn(
                'rounded-full border px-1.5 py-0.5 font-mono text-[9.5px] font-medium leading-none',
                deltaTone(change.deltaCriticalResources),
              )}
            >
              {signed(change.deltaCriticalResources)} crit
            </span>
          ) : null}
          {change.deltaResources !== 0 ? (
            <span
              className={cn(
                'rounded-full border px-1.5 py-0.5 font-mono text-[9.5px] font-medium leading-none',
                deltaTone(change.deltaResources),
              )}
            >
              {signed(change.deltaResources)} total
            </span>
          ) : null}
        </div>
      </div>
      <div className="mt-1 truncate font-mono text-[10px] text-slate-500">
        {change.externalId} · resources {change.beforeResources} → {change.afterResources} · critical{' '}
        {change.beforeCriticalResources} → {change.afterCriticalResources}
      </div>
    </div>
  );
}

interface WhatIfPanelProps {
  active: boolean;
  removedEdges: GraphEdge[];
  nodeById: Map<string, GraphNode>;
  simulation: SimulationResponse | undefined;
  loading: boolean;
  error: string | null;
  selectedKey: string | null;
  onRetry: () => void;
  onRestoreEdge: (edgeId: number) => void;
  onSelectFinding: (finding: Finding) => void;
  onSelectNode: (externalId: string) => void;
}

export function WhatIfPanel({
  active,
  removedEdges,
  nodeById,
  simulation,
  loading,
  error,
  selectedKey,
  onRetry,
  onRestoreEdge,
  onSelectFinding,
  onSelectNode,
}: WhatIfPanelProps) {
  if (!active) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-5 py-10 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/25 bg-amber-500/10 text-amber-300">
          <FlaskConical className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className="mt-4 text-[15px] font-semibold tracking-tight text-slate-100">
          Simulate a change before you make it
        </h3>
        <p className="mt-2 max-w-[300px] text-[12.5px] leading-relaxed text-slate-400">
          Remove any edge from the graph and the full analyzer re-runs against the modified graph — in
          memory, without touching the saved snapshot.
        </p>
        <ol className="mt-5 w-full max-w-[300px] space-y-2 text-left">
          {[
            'Click an edge on the graph',
            'Choose “Remove edge in what-if”',
            'Review resolved findings and blast-radius shifts',
          ].map((step, index) => (
            <li key={step} className="flex items-start gap-2.5 text-[12px] leading-snug text-slate-300">
              <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-amber-400/25 bg-amber-500/10 font-mono text-[10px] text-amber-200">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
        <p className="mt-5 inline-flex items-center gap-1.5 text-[11px] text-slate-600">
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
          Nothing is persisted — reset at any time.
        </p>
      </div>
    );
  }

  if (!simulation) {
    if (error) {
      return (
        <div className="space-y-3 p-4 sm:p-5">
          <Notice
            tone="error"
            title="Simulation failed"
            action={
              <button
                type="button"
                onClick={onRetry}
                className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-100 transition hover:bg-rose-500/20"
              >
                Retry
              </button>
            }
          >
            {error}
          </Notice>
        </div>
      );
    }
    return (
      <div className="p-4 sm:p-5" role="status" aria-live="polite">
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-6 py-12 text-center">
          <Spinner className="h-5 w-5 text-amber-300" />
          <div className="text-[13px] font-medium text-slate-200">Re-running the analyzer…</div>
          <div className="max-w-[280px] text-[11.5px] leading-relaxed text-slate-500">
            Running BFS, Tarjan SCC, DFS and the shadow-admin check on the modified graph.
          </div>
        </div>
      </div>
    );
  }

  const { baseline, simulated } = simulation;
  const resolved = simulation.resolvedFindings;
  const introduced = simulation.introducedFindings;
  const blastChanges = simulation.blastRadiusChanges
    .filter((change) => change.deltaResources !== 0 || change.deltaCriticalResources !== 0)
    .slice()
    .sort(
      (a, b) =>
        a.deltaCriticalResources - b.deltaCriticalResources || a.deltaResources - b.deltaResources,
    );

  return (
    <div className="space-y-5 p-4 sm:p-5">
      {error ? (
        <Notice
          tone="error"
          title="Could not refresh simulation"
          action={
            <button
              type="button"
              onClick={onRetry}
              className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-100 transition hover:bg-rose-500/20"
            >
              Retry
            </button>
          }
        >
          {error}
        </Notice>
      ) : null}

      <section>
        <div className="flex items-center justify-between gap-2">
          <div className="eyebrow">Simulated impact</div>
          {loading ? (
            <span className="inline-flex items-center gap-1.5 text-[10.5px] text-amber-200">
              <Spinner className="h-3 w-3" /> Updating
            </span>
          ) : null}
        </div>
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <DeltaTile label="Findings" before={baseline.totalFindings} after={simulated.totalFindings} />
          <DeltaTile
            label="Critical"
            before={baseline.criticalFindings}
            after={simulated.criticalFindings}
          />
          <DeltaTile label="High" before={baseline.highFindings} after={simulated.highFindings} />
          <DeltaTile
            label="Escalation paths"
            before={baseline.escalationPaths}
            after={simulated.escalationPaths}
          />
          <DeltaTile label="Cycles" before={baseline.cycles} after={simulated.cycles} />
          <DeltaTile
            label="Shadow admins"
            before={baseline.shadowAdmins}
            after={simulated.shadowAdmins}
          />
        </div>
        <p className="mt-2 text-[11px] text-slate-500">
          {pluralize(simulation.persistingFindingCount, 'finding')} persist unchanged across the
          simulation.
        </p>
      </section>

      <section>
        <SectionHeading
          icon={Scissors}
          title="Removed edges"
          count={removedEdges.length}
          iconClass="text-amber-300"
        />
        <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
          Hidden from the graph while the simulation is active. Restore any edge to re-run the analyzer.
        </p>
        <div className="mt-2.5 space-y-1.5">
          {removedEdges.map((edge) => {
            const source = nodeById.get(edge.source);
            const target = nodeById.get(edge.target);
            const sourceLabel = source?.label ?? edge.source;
            const targetLabel = target?.label ?? edge.target;
            return (
              <div
                key={edge.id}
                className="flex items-center gap-2 rounded-lg border border-amber-400/15 bg-amber-500/[0.04] px-2.5 py-2"
              >
                <Scissors className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] text-slate-200">
                    {sourceLabel} <span className="text-slate-600">→</span> {targetLabel}
                  </div>
                  <div className="truncate font-mono text-[9.5px] text-slate-500">
                    {edge.edgeType} · #{edge.id}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRestoreEdge(edge.id)}
                  title="Restore this edge"
                  aria-label={`Restore edge ${sourceLabel} to ${targetLabel}`}
                  className="rounded-md p-1.5 text-slate-400 transition hover:bg-white/[0.07] hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <SectionHeading
          icon={CircleCheck}
          title="Resolved findings"
          count={resolved.length}
          iconClass="text-emerald-300"
        />
        <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
          Present in the saved snapshot, gone on the simulated graph.
        </p>
        {resolved.length === 0 ? (
          <p className="mt-2.5 rounded-xl border border-dashed border-white/[0.08] px-3 py-3 text-[12px] text-slate-500">
            This change does not resolve any existing finding.
          </p>
        ) : (
          <div className="mt-2.5 space-y-1.5">
            {resolved.map((finding) => (
              <FindingListItem key={finding.key} finding={finding} density="compact" />
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionHeading
          icon={CircleAlert}
          title="Introduced findings"
          count={introduced.length}
          iconClass={introduced.length > 0 ? 'text-rose-300' : 'text-slate-500'}
        />
        <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
          New on the simulated graph. Select one to trace its path on the graph.
        </p>
        {introduced.length === 0 ? (
          <p className="mt-2.5 rounded-xl border border-dashed border-white/[0.08] px-3 py-2.5 text-[12px] text-slate-500">
            No new findings are introduced by this change.
          </p>
        ) : (
          <div className="mt-2.5 space-y-1.5">
            {introduced.map((finding) => (
              <FindingListItem
                key={finding.key}
                finding={finding}
                density="compact"
                active={selectedKey === finding.key}
                onClick={() => onSelectFinding(finding)}
              />
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionHeading
          icon={Activity}
          title="Blast-radius shifts"
          count={blastChanges.length}
          iconClass="text-accent-300"
        />
        <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
          Identities whose reachable resources or critical exposure changed. Select a name to focus it.
        </p>
        {blastChanges.length === 0 ? (
          <p className="mt-2.5 rounded-xl border border-dashed border-white/[0.08] px-3 py-3 text-[12px] text-slate-500">
            Reachability is unchanged for every identity.
          </p>
        ) : (
          <div className="mt-2.5 space-y-1.5">
            {blastChanges.map((change) => (
              <BlastChangeRow key={change.externalId} change={change} onSelectNode={onSelectNode} />
            ))}
          </div>
        )}
      </section>

      <p className="flex items-start gap-1.5 border-t border-white/[0.06] pt-3 text-[11px] leading-relaxed text-slate-600">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Simulation is ephemeral — the saved snapshot, its edges and its findings stay untouched.
      </p>
    </div>
  );
}
