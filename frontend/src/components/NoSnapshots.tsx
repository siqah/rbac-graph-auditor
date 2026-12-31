import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Database, UploadCloud } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { canWrite } from '../lib/permissions';
import { useShell } from '../lib/shell';
import { errorMessage } from '../lib/utils';
import { Button, Notice, buttonClass } from './ui';

const JSON_PREVIEW = `{
  "nodes": [
    { "id": "user:alice", "type": "USER", "label": "Alice" }
  ],
  "edges": [
    { "source": "user:alice", "target": "group:platform", "type": "MEMBER_OF" }
  ]
}`;

const CSV_PREVIEW = `source,target,edge_type
user:alice,group:platform,MEMBER_OF
group:platform,role:deployer,MEMBER_OF`;

export function NoSnapshots({
  title = 'This workspace has no snapshots yet',
  description,
}: {
  title?: string;
  description?: string;
}) {
  const { demoEnabled } = useAuth();
  const { workspace, selectSnapshot } = useShell();
  const queryClient = useQueryClient();
  const canWriteWorkspace = canWrite(workspace.role);
  const demoAvailable = demoEnabled && canWriteWorkspace;
  const copy =
    description ??
    (!canWriteWorkspace
      ? 'This workspace has no snapshots yet. Snapshots are added by owners and editors — through an upload, the demo dataset or a connector. Once one exists you can review findings, drift and evidence here.'
      : demoEnabled
        ? 'Load the 60-node Northwind Logistics enterprise demo — a baseline and a post-change snapshot designed to show drift — or upload your own IAM export as JSON or CSV.'
        : 'Upload your own IAM export as JSON or CSV to start analyzing escalation paths, blast radius and drift.');

  const demoMutation = useMutation({
    mutationFn: () => api.loadDemo(workspace.id),
    onSuccess: async (response) => {
      await queryClient.invalidateQueries({ queryKey: ['snapshots', workspace.id] });
      const newest = response.snapshots[0];
      if (newest) {
        selectSnapshot(newest.id);
      }
    },
  });

  const meta: Array<[string, string]> = demoAvailable
    ? [
        ['Dataset', '60 nodes · 68 edges'],
        ['Snapshots', 'Baseline + post-change'],
        ['Analysis', 'Findings in under a second'],
      ]
    : [
        ['Input', 'JSON or CSV · up to 5 MB'],
        ['Engine', 'BFS · Tarjan SCC · DFS'],
        ['Proof', '0 LLM calls'],
      ];

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-canvas/60 px-4 py-2.5 sm:px-6">
        <div className="eyebrow">Workspace · {workspace.name}</div>
        <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-400">
          0 snapshots
        </span>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)]">
        <div className="flex flex-col justify-center px-5 py-8 sm:px-8 sm:py-10">
          <div className="eyebrow">Onboarding</div>
          <h2 className="mt-2 text-[22px] font-semibold leading-tight tracking-[-0.03em] text-ink-950 sm:text-[25px]">
            {title}
          </h2>
          <p className="mt-2.5 max-w-lg text-[13px] leading-relaxed text-ink-500">{copy}</p>

          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-center">
            {demoAvailable ? (
              <Button
                size="lg"
                loading={demoMutation.isPending}
                onClick={() => demoMutation.mutate()}
                icon={demoMutation.isPending ? undefined : Database}
                className="w-full sm:w-auto"
              >
                {demoMutation.isPending ? 'Seeding demo workspace…' : 'Load Enterprise Demo Graph'}
              </Button>
            ) : null}
            {canWriteWorkspace ? (
              <Link
                to="/app/snapshots#upload"
                className={buttonClass(
                  demoAvailable ? 'secondary' : 'primary',
                  'lg',
                  'w-full sm:w-auto',
                )}
              >
                Upload JSON or CSV
              </Link>
            ) : (
              <Link
                to="/app/team"
                className={buttonClass('secondary', 'lg', 'w-full sm:w-auto')}
              >
                View workspace roles
              </Link>
            )}
          </div>

          {demoMutation.isError ? (
            <Notice tone="error" className="mt-4 max-w-lg">
              {errorMessage(demoMutation.error)}
            </Notice>
          ) : null}

          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[10px] text-ink-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-safe" aria-hidden="true" />
              Deterministic analysis
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-ink-500" aria-hidden="true" />
              No agents or graph database
            </span>
          </div>
        </div>

        <div className="border-t border-line bg-canvas/50 p-4 sm:p-6 lg:border-l lg:border-t-0">
          <div className="rounded-md border border-dashed border-line-strong bg-paper p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-mono text-[9.5px] font-medium uppercase tracking-[0.14em] text-ink-400">
                <UploadCloud className="h-3.5 w-3.5 text-ink-500" aria-hidden="true" />
                Drop an IAM export
              </span>
              <span className="flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.08em]">
                <span className="rounded border border-line bg-canvas px-1.5 py-0.5 text-ink-500">
                  JSON
                </span>
                <span className="rounded border border-line bg-canvas px-1.5 py-0.5 text-ink-500">
                  CSV
                </span>
              </span>
            </div>

            <div className="mt-3 space-y-2">
              <div className="overflow-hidden rounded border border-line bg-canvas">
                <div className="flex items-center justify-between border-b border-line px-2.5 py-1.5">
                  <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-400">
                    policy.json
                  </span>
                  <span className="font-mono text-[9px] text-ink-400">nodes + edges</span>
                </div>
                <pre className="code-block overflow-x-auto p-2.5 font-mono text-[10px] leading-relaxed text-ink-500">
                  <code>{JSON_PREVIEW}</code>
                </pre>
              </div>
              <div className="overflow-hidden rounded border border-line bg-canvas">
                <div className="flex items-center justify-between border-b border-line px-2.5 py-1.5">
                  <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-400">
                    policy.csv
                  </span>
                  <span className="font-mono text-[9px] text-ink-400">edge list</span>
                </div>
                <pre className="code-block overflow-x-auto p-2.5 font-mono text-[10px] leading-relaxed text-ink-500">
                  <code>{CSV_PREVIEW}</code>
                </pre>
              </div>
            </div>
          </div>

          <p className="mt-3 font-mono text-[10px] leading-relaxed text-ink-400">
            Typed ids infer node types · missing endpoints auto-created with warnings · max 5 MB
          </p>
        </div>
      </div>

      {canWriteWorkspace ? (
        <dl className="grid grid-cols-1 divide-y divide-line border-t border-line text-left sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {meta.map(([label, value]) => (
            <div key={label} className="px-6 py-3.5 sm:px-8">
              <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-400">
                {label}
              </dt>
              <dd className="mt-1 font-mono text-[11.5px] text-ink-800">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
