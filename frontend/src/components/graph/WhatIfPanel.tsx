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

function deltaInk(delta: number): string {
  if (delta === 0) return 'text-ink-500';
  return delta < 0 ? 'text-safe' : 'text-critical';
}

function DeltaTile({ label, before, after }: { label: string; before: number; after: number }) {
  const delta = after - before;
  return (
    <div className="min-w-0 rounded-md border border-line bg-canvas px-2.5 py-2">
      <div className="flex items-center justify-between gap-1.5">
        <span className="truncate font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
          {label}
        </span>
        <span className={cn('shrink-0 font-mono text-[9.5px] font-semibold leading-none', deltaInk(delta))}>
          {signed(delta)}
        </span>
      </div>
      <div className="mt-1.5 flex items-baseline gap-1.5 font-mono">
        <span className="text-[11px] text-ink-500">{before}</span>
        <span className="text-[10px] text-ink-400" aria-hidden="true">
          →
        </span>
        <span className="text-[16px] font-semibold leading-none text-ink-950">{after}</span>
      </div>
    </div>
  );
}

function SectionHeading({
  title,
  count,
}: {
  title: string;
  count: number;
}) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-line pb-1.5">
      <h3 className="text-[12px] font-semibold tracking-[-0.01em] text-ink-950">{title}</h3>
      <span className="font-mono text-[10px] text-ink-400">{count}</span>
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
    <div className="rounded-md border border-line bg-canvas px-2.5 py-2">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onSelectNode(change.externalId)}
          title={`Inspect ${change.label} in the graph`}
          className="min-w-0 truncate text-left text-[12px] font-medium text-ink-900 underline decoration-transparent underline-offset-2 transition-colors hover:text-ink-950 hover:decoration-line-strong"
        >
          {change.label}
        </button>
        <div className="flex shrink-0 items-center gap-1.5 font-mono text-[9.5px] font-medium leading-none">
          {change.deltaCriticalResources !== 0 ? (
            <span className={deltaInk(change.deltaCriticalResources)}>
              {signed(change.deltaCriticalResources)} crit
            </span>
          ) : null}
          {change.deltaResources !== 0 ? (
            <span className={deltaInk(change.deltaResources)}>
              {signed(change.deltaResources)} total
            </span>
          ) : null}
        </div>
      </div>
      <div className="mt-1 truncate font-mono text-[10px] text-ink-400">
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
        <div className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-ink-400">What-if</div>
        <h3 className="mt-3 text-[15px] font-semibold tracking-[-0.02em] text-ink-950">
          Simulate a change before you make it
        </h3>
        <p className="mt-2 max-w-[300px] text-[12.5px] leading-relaxed text-ink-500">
          Remove any edge from the graph and the full analyzer re-runs against the modified graph — in
          memory, without touching the saved snapshot.
        </p>
        <ol className="mt-6 w-full max-w-[300px] border-t border-line text-left">
          {[
            'Click an edge on the graph',
            'Choose “Remove edge in what-if”',
            'Review resolved findings and blast-radius shifts',
          ].map((step, index) => (
            <li
              key={step}
              className="flex items-start gap-3 border-b border-line py-2.5 text-[12px] leading-snug text-ink-700"
            >
              <span className="font-mono text-[10px] leading-5 text-ink-400">0{index + 1}</span>
              {step}
            </li>
          ))}
        </ol>
        <p className="mt-5 text-[11px] text-ink-400">Nothing is persisted — reset at any time.</p>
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
                className="rounded border border-line bg-paper px-2.5 py-1 text-[11px] font-medium text-ink-900 transition-colors hover:border-line-strong hover:bg-raised"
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
      <div className="space-y-4 p-4 sm:p-5" role="status" aria-live="polite">
        <span className="sr-only">
          Re-running the analyzer on the modified graph: BFS, Tarjan SCC, DFS and the shadow-admin
          check.
        </span>
        <div aria-hidden="true" className="space-y-4">
          <div>
            <div className="skeleton h-2.5 w-28 rounded" />
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              {[0, 1, 2, 3, 4, 5].map((index) => (
                <div key={index} className="rounded-md border border-line bg-raised/60 p-3">
                  <div className="skeleton h-2.5 w-16 rounded" />
                  <div className="skeleton mt-2.5 h-5 w-20 rounded" />
                  <div className="skeleton mt-2 h-2.5 w-12 rounded opacity-70" />
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-md border border-line bg-canvas p-3">
            <div className="skeleton h-2.5 w-24 rounded" />
            <div className="skeleton mt-3 h-3 w-full rounded" />
            <div className="skeleton mt-2 h-3 w-4/5 rounded" />
            <div className="skeleton mt-2 h-3 w-2/3 rounded" />
          </div>
          <p className="px-1 text-center font-mono text-[10px] text-ink-400">
            Running BFS, Tarjan SCC, DFS and the shadow-admin check…
          </p>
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
              className="rounded border border-line bg-paper px-2.5 py-1 text-[11px] font-medium text-ink-900 transition-colors hover:border-line-strong hover:bg-raised"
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
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-ink-400">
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
        <p className="mt-2 text-[11px] text-ink-400">
          {pluralize(simulation.persistingFindingCount, 'finding')} persist unchanged across the
          simulation.
        </p>
      </section>

      <section>
        <SectionHeading title="Removed edges" count={removedEdges.length} />
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-400">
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
                className="flex items-center gap-2 rounded-md border border-line border-l-2 border-l-critical bg-canvas px-2.5 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] text-ink-900">
                    {sourceLabel} <span className="text-ink-400">→</span> {targetLabel}
                  </div>
                  <div className="truncate font-mono text-[9.5px] text-ink-400">
                    {edge.edgeType} · #{edge.id}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRestoreEdge(edge.id)}
                  title="Restore this edge"
                  aria-label={`Restore edge ${sourceLabel} to ${targetLabel}`}
                  className="rounded-sm border border-line bg-canvas px-2 py-1 font-mono text-[9px] uppercase tracking-[0.06em] text-ink-600 transition-colors hover:border-line-strong hover:bg-mist hover:text-ink-950"
                >
                  Restore
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <SectionHeading title="Resolved findings" count={resolved.length} />
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-400">
          Present in the saved snapshot, gone on the simulated graph.
        </p>
        {resolved.length === 0 ? (
          <p className="mt-2.5 rounded border border-dashed border-line px-3 py-3 text-[12px] text-ink-400">
            This change does not resolve any existing finding.
          </p>
        ) : (
          <div className="mt-2.5 space-y-1">
            {resolved.map((finding) => (
              <FindingListItem key={finding.key} finding={finding} density="compact" />
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionHeading title="Introduced findings" count={introduced.length} />
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-400">
          New on the simulated graph. Select one to trace its path on the graph.
        </p>
        {introduced.length === 0 ? (
          <p className="mt-2.5 rounded border border-dashed border-line px-3 py-2.5 text-[12px] text-ink-400">
            No new findings are introduced by this change.
          </p>
        ) : (
          <div className="mt-2.5 space-y-1">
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
        <SectionHeading title="Blast-radius shifts" count={blastChanges.length} />
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-400">
          Identities whose reachable resources or critical exposure changed. Select a name to focus it.
        </p>
        {blastChanges.length === 0 ? (
          <p className="mt-2.5 rounded border border-dashed border-line px-3 py-3 text-[12px] text-ink-400">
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

      <p className="border-t border-line pt-3 text-[11px] leading-relaxed text-ink-400">
        Simulation is ephemeral — the saved snapshot, its edges and its findings stay untouched.
      </p>
    </div>
  );
}
