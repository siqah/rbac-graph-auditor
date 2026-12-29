import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { canWrite } from '../lib/permissions';
import { useShell } from '../lib/shell';
import { errorMessage } from '../lib/utils';
import { Button, Notice, buttonClass } from './ui';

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

  return (
    <div className="panel overflow-hidden">
      <div className="border-b border-line bg-canvas/60 px-6 py-3 sm:px-10">
        <div className="eyebrow">Workspace · {workspace.name}</div>
      </div>
      <div className="mx-auto max-w-2xl px-6 py-12 text-center sm:px-10 sm:py-16">
        <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.025em] text-ink-950 sm:text-[26px]">
          {title}
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-[13.5px] leading-relaxed text-ink-500">{copy}</p>

        <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
          {demoAvailable ? (
            <Button
              size="lg"
              loading={demoMutation.isPending}
              onClick={() => demoMutation.mutate()}
              className="w-full sm:w-auto"
            >
              {demoMutation.isPending ? 'Seeding demo workspace…' : 'Load 60-node enterprise demo'}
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
          <Notice tone="error" className="mx-auto mt-5 max-w-lg text-left">
            {errorMessage(demoMutation.error)}
          </Notice>
        ) : null}
      </div>
      {canWriteWorkspace ? (
        <dl className="grid grid-cols-1 divide-y divide-line border-t border-line text-left sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {[
            ['Dataset', '60 nodes · 68 edges'],
            ['Snapshots', 'Baseline + post-change'],
            ['Analysis', 'Findings in under a second'],
          ].map(([label, value]) => (
            <div key={label} className="px-6 py-4 sm:px-8">
              <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-400">{label}</dt>
              <dd className="mt-1 font-mono text-[11.5px] text-ink-800">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
