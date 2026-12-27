import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Database, Sparkles, Upload } from 'lucide-react';
import { api } from '../lib/api';
import { useShell } from '../lib/shell';
import { errorMessage } from '../lib/utils';
import { Button, Notice, buttonClass } from './ui';

export function NoSnapshots({
  title = 'This workspace has no snapshots yet',
  description = 'Load the 60-node Northwind Logistics enterprise demo — a baseline and a post-change snapshot designed to show drift — or upload your own IAM export as JSON or CSV.',
}: {
  title?: string;
  description?: string;
}) {
  const { workspace, selectSnapshot } = useShell();
  const queryClient = useQueryClient();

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
    <div className="panel relative overflow-hidden">
      <div className="dot-grid pointer-events-none absolute inset-0 opacity-50" aria-hidden="true" />
      <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-accent-400/10 blur-3xl" aria-hidden="true" />
      <div className="relative mx-auto max-w-2xl px-6 py-12 text-center sm:px-10 sm:py-16">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-accent-400/25 bg-accent-400/10 text-accent-300 shadow-glow">
          <Database className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="eyebrow mt-5">Workspace · {workspace.name}</div>
        <h2 className="mt-2 text-xl font-semibold tracking-tight text-white sm:text-2xl">{title}</h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-400">{description}</p>

        <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button
            size="lg"
            icon={Sparkles}
            loading={demoMutation.isPending}
            onClick={() => demoMutation.mutate()}
            className="w-full sm:w-auto"
          >
            {demoMutation.isPending ? 'Seeding demo workspace…' : 'Load 60-node enterprise demo'}
          </Button>
          <Link to="/app/snapshots#upload" className={buttonClass('secondary', 'lg', 'w-full sm:w-auto')}>
            <Upload className="h-[18px] w-[18px]" aria-hidden="true" />
            Upload JSON or CSV
          </Link>
        </div>

        {demoMutation.isError ? (
          <Notice tone="error" className="mx-auto mt-5 max-w-lg text-left">
            {errorMessage(demoMutation.error)}
          </Notice>
        ) : null}

        <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[11.5px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1 w-1 rounded-full bg-slate-600" /> 60 nodes · 68 edges
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1 w-1 rounded-full bg-slate-600" /> Baseline + post-change snapshots
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1 w-1 rounded-full bg-slate-600" /> Creates findings in under a second
          </span>
        </div>
      </div>
    </div>
  );
}
