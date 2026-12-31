import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { NoSnapshots } from '../components/NoSnapshots';
import {
  Button,
  ErrorBlock,
  FindingTypeBadge,
  LoadingBlock,
  Notice,
  PageHeader,
  SeverityBadge,
  SourceBadge,
  buttonClass,
  sourceLabel,
} from '../components/ui';
import { api } from '../lib/api';
import { canWrite, roleLabel } from '../lib/permissions';
import { useShell } from '../lib/shell';
import type { EvidenceReport, Finding } from '../lib/types';
import {
  cn,
  downloadBlob,
  errorMessage,
  formatDate,
  formatDateShort,
  pluralize,
  timeAgo,
} from '../lib/utils';

function MetaCell({
  label,
  value,
  sub,
  mono = false,
}: {
  label: string;
  value: string;
  sub?: string;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-ink-400">
        {label}
      </dt>
      <dd
        className={cn(
          'mt-1 break-words font-medium text-ink-950',
          mono ? 'font-mono text-[11.5px]' : 'text-[13px]',
        )}
      >
        {value}
      </dd>
      {sub ? (
        <dd className="mt-0.5 break-all font-mono text-[10px] leading-relaxed text-ink-400">
          {sub}
        </dd>
      ) : null}
    </div>
  );
}

function SummaryStat({
  label,
  value,
  sub,
}: {
  label: string;
  value: number;
  sub: string;
}) {
  return (
    <div className="min-w-0 bg-paper p-4">
      <div className="font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-ink-400">
        {label}
      </div>
      <div className="mt-2 text-[30px] font-semibold leading-none tracking-[-0.03em] text-ink-950">
        {value}
      </div>
      <div className="mt-2.5 text-[11.5px] leading-relaxed text-ink-500">{sub}</div>
    </div>
  );
}

function endpointLabel(externalId: string, labels: Map<string, string>): string {
  const label = labels.get(externalId);
  if (!label || !label.trim() || label === externalId) return externalId;
  return `${externalId} (${label})`;
}

function ProofHops({ finding, className }: { finding: Finding; className?: string }) {
  const labels = new Map(finding.path.nodes.map((node) => [node.externalId, node.label]));
  const edges = finding.path.edges;
  if (edges.length === 0) {
    const trail = finding.path.nodes
      .map((node) => endpointLabel(node.externalId, labels))
      .join(' → ');
    return (
      <p
        className={cn(
          'break-words font-mono text-[10.5px] leading-relaxed text-ink-500',
          className,
        )}
      >
        {trail || 'No proof path recorded for this finding.'}
      </p>
    );
  }
  return (
    <ol className={cn('space-y-1', className)}>
      {edges.map((edge, index) => (
        <li
          key={`${edge.source}-${edge.target}-${edge.edgeType}-${index}`}
          className="avoid-break flex items-start gap-2"
        >
          <span
            className="mt-0.5 shrink-0 font-mono text-[9.5px] text-ink-400"
            aria-hidden="true"
          >
            {String(index + 1).padStart(2, '0')}
          </span>
          <span className="min-w-0 break-words font-mono text-[10.5px] leading-relaxed text-ink-700">
            {endpointLabel(edge.source, labels)}
            <span className="text-accent-700"> -[{edge.edgeType}]-&gt; </span>
            {endpointLabel(edge.target, labels)}
          </span>
        </li>
      ))}
    </ol>
  );
}

function EvidenceFinding({ finding, index }: { finding: Finding; index: number }) {
  return (
    <article className="avoid-break py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <SeverityBadge
            severity={finding.severity}
            className={finding.severity === 'CRITICAL' ? 'evidence-critical' : undefined}
          />
          <FindingTypeBadge type={finding.findingType} />
          <span className="font-mono text-[10px] text-ink-400">
            #{String(index + 1).padStart(2, '0')}
          </span>
        </div>
        <span className="break-all font-mono text-[10px] text-ink-400" title={finding.id}>
          {finding.key}
        </span>
      </div>
      <h4 className="mt-2.5 text-[13.5px] font-semibold leading-snug tracking-[-0.01em] text-ink-950">
        {finding.title}
      </h4>
      <p className="mt-1 text-[12.5px] leading-relaxed text-ink-600">{finding.description}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10.5px] text-ink-400">
        <span className="break-all text-ink-700">{finding.sourceExternalId}</span>
        {finding.targetExternalId ? (
          <>
            <span aria-hidden="true">→</span>
            <span className="break-all text-ink-700">{finding.targetExternalId}</span>
          </>
        ) : null}
      </div>
      <div className="mt-3 border-t border-line pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-ink-400">
            Proof path
          </span>
          <span className="font-mono text-[10px] text-ink-400">
            {pluralize(finding.path.edges.length, 'hop')}
          </span>
        </div>
        <ProofHops finding={finding} className="mt-2" />
      </div>
    </article>
  );
}

function EvidenceDocument({ report }: { report: EvidenceReport }) {
  const { snapshot, summary, generatedBy } = report;
  return (
    <article className="evidence-document space-y-5 print:space-y-4" aria-label="Evidence document">
      {/* Masthead */}
      <section className="panel p-5 sm:p-6 print:border-0 print:p-0">
        <div className="flex flex-col gap-4 border-b border-line pb-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="eyebrow">Access review evidence pack</div>
            <h2 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.03em] text-ink-950 sm:text-[28px]">
              {snapshot.label}
            </h2>
            <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-500">
              Prepared for{' '}
              <span className="font-medium text-ink-800">{report.workspace.name}</span> from{' '}
              <SourceBadge source={snapshot.source} className="mx-0.5 align-middle" /> snapshot{' '}
              <span className="break-all font-mono text-[11.5px] text-ink-700">{snapshot.id}</span>,
              captured {formatDate(snapshot.createdAt)}.
            </p>
          </div>
          <div className="shrink-0 rounded border border-line bg-canvas px-3 py-2.5">
            <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-ink-400">
              Evidence generated
            </div>
            <div className="mt-1 text-[12.5px] font-medium text-ink-900">
              {formatDate(report.generatedAt)}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-ink-400">
              {timeAgo(report.generatedAt)}
            </div>
          </div>
        </div>

        <dl className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetaCell label="Workspace" value={report.workspace.name} sub={report.workspace.id} />
          <MetaCell
            label="Snapshot"
            value={snapshot.label}
            sub={`${sourceLabel(snapshot.source)} · ${snapshot.totalNodes} nodes / ${snapshot.totalEdges} edges`}
          />
          <MetaCell
            label="Captured"
            value={formatDateShort(snapshot.createdAt)}
            sub={snapshot.createdAt}
          />
          <MetaCell
            label="Prepared by"
            value={generatedBy.displayName || generatedBy.email}
            sub={`${generatedBy.email} · ${generatedBy.role} (${roleLabel(generatedBy.role)})`}
          />
        </dl>
      </section>

      {/* Scope summary */}
      <section
        className="avoid-break panel p-5 sm:p-6 print:border-0 print:p-0"
        aria-label="Evidence summary"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
          <div>
            <div className="eyebrow">Scope summary</div>
            <h3 className="mt-1.5 text-[15px] font-semibold tracking-[-0.015em] text-ink-950">
              Snapshot exposure at a glance
            </h3>
          </div>
          <span className="rounded-sm border border-line bg-canvas px-2.5 py-1 font-mono text-[10.5px] text-ink-700">
            {pluralize(summary.totalFindings, 'finding')}
          </span>
        </div>

        <div className="mt-4 grid gap-px overflow-hidden rounded border border-line bg-line sm:grid-cols-2 xl:grid-cols-4">
          <SummaryStat
            label="Total findings"
            value={summary.totalFindings}
            sub={`${summary.criticalFindings} critical · ${summary.highFindings} high · ${summary.mediumFindings} medium`}
          />
          <SummaryStat
            label="Critical escalation paths"
            value={summary.criticalEscalationPaths}
            sub={`${summary.highEscalationPaths} high · ${summary.escalationPaths} total escalation paths`}
          />
          <SummaryStat
            label="Circular inheritance"
            value={summary.cycles}
            sub={
              summary.cycles === 0
                ? 'No cycles detected by Tarjan SCC.'
                : `${pluralize(summary.cycles, 'cycle')} in the inheritance graph.`
            }
          />
          <SummaryStat
            label="Shadow admins"
            value={summary.shadowAdmins}
            sub={`${pluralize(summary.userCount, 'identity', 'identities')} · ${pluralize(summary.criticalResourceCount, 'critical resource')}`}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-7 gap-y-1.5 rounded border border-line bg-canvas/60 px-3.5 py-2.5 text-[11.5px] text-ink-500">
          <span>
            <span className="text-ink-400">Nodes</span>{' '}
            <span className="font-mono text-ink-900">{summary.totalNodes}</span>
          </span>
          <span>
            <span className="text-ink-400">Edges</span>{' '}
            <span className="font-mono text-ink-900">{summary.totalEdges}</span>
          </span>
          <span>
            <span className="text-ink-400">Identities</span>{' '}
            <span className="font-mono text-ink-900">{summary.userCount}</span>
          </span>
          <span>
            <span className="text-ink-400">Critical resources</span>{' '}
            <span className="font-mono text-ink-900">{summary.criticalResourceCount}</span>
          </span>
          <span>
            <span className="text-ink-400">Escalation paths</span>{' '}
            <span className="font-mono text-ink-900">{summary.escalationPaths}</span>
          </span>
        </div>
      </section>

      {/* Findings & proof paths */}
      <section
        className="panel p-5 sm:p-6 print:border-0 print:p-0"
        aria-label="Evidence findings"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
          <div>
            <div className="eyebrow">Findings & proof paths</div>
            <h3 className="mt-1.5 text-[15px] font-semibold tracking-[-0.015em] text-ink-950">
              Every finding with its proof
            </h3>
            <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-ink-500">
              Ordered by severity and type. Each proof path mirrors the CSV{' '}
              <span className="font-mono text-[11px]">proof_path</span> column:{' '}
              <span className="font-mono text-[11px]">
                source (label) -[EDGE]-&gt; target (label)
              </span>
              .
            </p>
          </div>
          <span className="rounded-sm border border-line bg-canvas px-2.5 py-1 font-mono text-[10.5px] text-ink-700">
            {pluralize(report.findings.length, 'finding')}
          </span>
        </div>

        {report.findings.length === 0 ? (
          <div className="mt-4 rounded border border-dashed border-line-strong px-4 py-5 text-[12.5px] leading-relaxed text-ink-600">
            <span className="font-medium text-ink-950">No findings in this snapshot.</span> The
            analyzer found no escalation paths, circular inheritance or shadow admins. The CSV
            export contains the header row only.
          </div>
        ) : (
          <div className="mt-4 divide-y divide-line border-t border-line">
            {report.findings.map((finding, index) => (
              <EvidenceFinding key={finding.id} finding={finding} index={index} />
            ))}
          </div>
        )}
      </section>

      {/* Blast radius */}
      <section
        className="panel p-5 sm:p-6 print:border-0 print:p-0"
        aria-label="Evidence blast radius"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
          <div>
            <div className="eyebrow">Identity blast radius</div>
            <h3 className="mt-1.5 text-[15px] font-semibold tracking-[-0.015em] text-ink-950">
              Reachability by identity
            </h3>
            <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-ink-500">
              Resources each identity can reach by DFS traversal, ranked by total reach then critical
              exposure.
            </p>
          </div>
          <span className="rounded-sm border border-line bg-canvas px-2.5 py-1 font-mono text-[10.5px] text-ink-700">
            {pluralize(report.blastRadius.length, 'identity', 'identities')}
          </span>
        </div>

        {report.blastRadius.length === 0 ? (
          <div className="mt-4 rounded border border-dashed border-line px-4 py-4 text-[12.5px] text-ink-400">
            No identities in this snapshot, so there is no blast radius to record.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[720px] border-collapse text-left text-[12px] print:min-w-0">
              <thead>
                <tr className="border-b border-line font-mono text-[9px] uppercase tracking-[0.12em] text-ink-400">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Rank
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Identity
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    Resources
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    Critical
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    High
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    Medium
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    Low
                  </th>
                  <th scope="col" className="py-2 text-right font-medium">
                    Roles
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {report.blastRadius.map((entry) => (
                  <tr key={entry.externalId} className="avoid-break align-top">
                    <td className="py-2.5 pr-3">
                      <span
                        className={cn(
                          'inline-flex h-6 min-w-[24px] items-center justify-center rounded-sm border px-1.5 font-mono text-[10px]',
                          entry.rank <= 3
                            ? 'border-ink-950 bg-ink-950 text-paper'
                            : 'border-line bg-canvas text-ink-500',
                        )}
                      >
                        {entry.rank}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-ink-950">{entry.label}</div>
                      <div className="break-all font-mono text-[10px] text-ink-400">
                        {entry.externalId}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-ink-900">
                      {entry.reachableResources}
                    </td>
                    <td
                      className={cn(
                        'py-2.5 pr-3 text-right font-mono font-medium',
                        entry.criticalResources > 0
                          ? 'text-critical evidence-critical'
                          : 'text-ink-400',
                      )}
                    >
                      {entry.criticalResources}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-ink-700">
                      {entry.highResources}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-ink-500">
                      {entry.mediumResources}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-ink-400">
                      {entry.lowResources}
                    </td>
                    <td className="py-2.5 text-right font-mono text-ink-700">
                      {entry.reachableRoles}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <footer className="avoid-break flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line px-1 pb-1 pt-4 font-mono text-[10px] text-ink-400">
        <span>
          RBAC Graph Auditor · Evidence pack · Snapshot {snapshot.id.slice(0, 8)}
        </span>
        <span className="break-all">
          Generated {report.generatedAt} by {generatedBy.email} ({generatedBy.role})
        </span>
      </footer>
    </article>
  );
}

export function EvidencePage() {
  const {
    workspace,
    snapshotsLoading,
    snapshotsError,
    refetchSnapshots,
    selectedSnapshot,
  } = useShell();
  const queryClient = useQueryClient();
  const canWriteWorkspace = canWrite(workspace.role);

  const [exportResult, setExportResult] = useState<{ fileName: string; rowCount: number } | null>(
    null,
  );
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    setExportResult(null);
    setExportError(null);
  }, [selectedSnapshot?.id]);

  const evidenceQuery = useQuery({
    queryKey: ['evidence', selectedSnapshot?.id],
    queryFn: () => api.getEvidence(selectedSnapshot!.id),
    enabled: !!selectedSnapshot,
  });

  const exportMutation = useMutation({
    mutationFn: async () => {
      const snapshotId = selectedSnapshot!.id;
      const file = await api.exportEvidenceCsv(snapshotId);
      return {
        file,
        rowCount: evidenceQuery.data?.findings.length ?? 0,
        fallbackName: `evidence-${snapshotId.slice(0, 8)}.csv`,
      };
    },
    onMutate: () => {
      setExportError(null);
      setExportResult(null);
    },
    onSuccess: async (result) => {
      const fileName = result.file.fileName ?? result.fallbackName;
      downloadBlob(fileName, result.file.blob);
      setExportResult({ fileName, rowCount: result.rowCount });
      await queryClient.invalidateQueries({ queryKey: ['audit', workspace.id] });
    },
    onError: (error) => {
      setExportError(errorMessage(error));
    },
  });

  const header = (
    <PageHeader
      eyebrow={`Evidence pack · ${workspace.name}`}
      title="Evidence pack"
      description={
        selectedSnapshot
          ? `Printable, audit-ready record for ${selectedSnapshot.label}: scope, findings with proof paths and identity blast radius. Any workspace member can view, print or export it; CSV downloads are recorded in the audit log.`
          : 'A printable, audit-ready record of a snapshot: scope, findings with proof paths and identity blast radius.'
      }
      className="print:hidden"
      actions={
        selectedSnapshot ? (
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Button
              variant="secondary"
              size="sm"
              disabled={!evidenceQuery.data}
              onClick={() => window.print()}
            >
              Print view
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={exportMutation.isPending}
              disabled={!evidenceQuery.data}
              onClick={() => exportMutation.mutate()}
            >
              {exportMutation.isPending ? 'Preparing CSV…' : 'Download CSV'}
            </Button>
          </div>
        ) : undefined
      }
    />
  );

  if (snapshotsLoading && !selectedSnapshot) {
    return (
      <div className="space-y-5">
        {header}
        <LoadingBlock label="Loading snapshots…" />
      </div>
    );
  }

  if (snapshotsError && !selectedSnapshot) {
    return (
      <div className="space-y-5">
        {header}
        <ErrorBlock message={snapshotsError} onRetry={refetchSnapshots} />
      </div>
    );
  }

  if (!selectedSnapshot) {
    return (
      <div className="space-y-5">
        {header}
        <NoSnapshots
          title="Evidence pack needs a snapshot"
          description={
            canWriteWorkspace
              ? 'Add a snapshot first — upload a JSON or CSV export, load the demo dataset or sync a connector. The evidence pack is built for whichever snapshot is active.'
              : 'No snapshot exists in this workspace yet. An owner or editor can add one by uploading an export, loading the demo dataset or syncing a connector. Once a snapshot exists, its evidence pack and CSV export appear here.'
          }
        />
      </div>
    );
  }

  if (evidenceQuery.isLoading) {
    return (
      <div className="space-y-5">
        {header}
        <LoadingBlock label={`Building evidence pack for ${selectedSnapshot.label}…`} />
      </div>
    );
  }

  if (evidenceQuery.isError || !evidenceQuery.data) {
    return (
      <div className="space-y-5">
        {header}
        <ErrorBlock
          title="Could not build the evidence pack"
          message={errorMessage(evidenceQuery.error)}
          onRetry={() => void evidenceQuery.refetch()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {header}

      {exportResult ? (
        <Notice
          tone="success"
          className="print:hidden"
          title={`Evidence CSV downloaded — ${exportResult.fileName}`}
          action={
            <Link to="/app/audit" className={buttonClass('secondary', 'sm')}>
              Open audit log
            </Link>
          }
        >
          Exported {pluralize(exportResult.rowCount, 'finding row')} with full proof paths. The
          export was recorded as <span className="font-mono text-[11px]">evidence.exported</span> in
          the workspace audit log.
        </Notice>
      ) : null}

      {exportError ? (
        <Notice
          tone="error"
          className="print:hidden"
          title="Could not export evidence CSV"
          action={
            <button
              type="button"
              onClick={() => setExportError(null)}
              className="rounded-sm px-1.5 py-0.5 font-mono text-[11px] text-ink-400 transition-colors hover:bg-mist hover:text-ink-800"
              aria-label="Dismiss evidence export error"
            >
              ×
            </button>
          }
        >
          {exportError}
        </Notice>
      ) : null}

      <EvidenceDocument report={evidenceQuery.data} />
    </div>
  );
}
