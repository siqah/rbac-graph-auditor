import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  Notice,
  PageHeader,
  SourceBadge,
  buttonClass,
  inputClass,
} from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { canWrite } from '../lib/permissions';
import {
  EDGE_TYPE_LABEL,
  NODE_TYPE_META,
  NODE_TYPE_ORDER,
  SENSITIVITY_META,
} from '../lib/presentation';
import { useShell } from '../lib/shell';
import type { EdgeType, IngestResponse, Sensitivity, Snapshot } from '../lib/types';
import {
  cn,
  downloadTextFile,
  errorMessage,
  formatDate,
  pluralize,
  timeAgo,
} from '../lib/utils';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_LABEL_LENGTH = 80;

const JSON_SAMPLE_OBJECT = {
  nodes: [
    { id: 'user:alice', type: 'USER', label: 'Alice Nguyen', sensitivity: 'LOW' },
    { id: 'group:platform', type: 'GROUP', label: 'Platform Engineering', sensitivity: 'LOW' },
    { id: 'role:deployer', type: 'ROLE', label: 'Release Deployer', sensitivity: 'HIGH' },
    { id: 'policy:BreakGlass', type: 'POLICY', label: 'Break-Glass Assume', sensitivity: 'CRITICAL' },
    { id: 'role:iam_admin', type: 'ROLE', label: 'IAM Administrator', sensitivity: 'CRITICAL' },
    { id: 'resource:iam_core', type: 'RESOURCE', label: 'IAM Core', sensitivity: 'CRITICAL' },
  ],
  edges: [
    { source: 'user:alice', target: 'group:platform', type: 'MEMBER_OF' },
    { source: 'group:platform', target: 'role:deployer', type: 'MEMBER_OF' },
    { source: 'role:deployer', target: 'policy:BreakGlass', type: 'GRANTS' },
    { source: 'policy:BreakGlass', target: 'role:iam_admin', type: 'ASSUMES' },
    { source: 'role:iam_admin', target: 'resource:iam_core', type: 'CAN_ADMIN' },
  ],
};
const JSON_SAMPLE = JSON.stringify(JSON_SAMPLE_OBJECT, null, 2);

const CSV_SAMPLE = `source,target,edge_type,source_type,source_label,target_type,target_sensitivity,target_label
user:alice,group:platform,MEMBER_OF,USER,Alice Nguyen,GROUP,LOW,Platform Engineering
group:platform,role:deployer,MEMBER_OF,GROUP,Platform Engineering,ROLE,HIGH,Release Deployer
role:deployer,policy:BreakGlass,GRANTS,ROLE,Release Deployer,POLICY,CRITICAL,Break-Glass Assume
policy:BreakGlass,role:iam_admin,ASSUMES,POLICY,Break-Glass Assume,ROLE,CRITICAL,IAM Administrator
role:iam_admin,resource:iam_core,CAN_ADMIN,ROLE,IAM Administrator,RESOURCE,CRITICAL,IAM Core`;

const EDGE_TYPE_ORDER: EdgeType[] = [
  'MEMBER_OF',
  'ASSUMES',
  'GRANTS',
  'CAN_READ',
  'CAN_WRITE',
  'CAN_DELETE',
  'CAN_ADMIN',
];
const SENSITIVITY_ORDER: Sensitivity[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fileKind(file: File): 'json' | 'csv' | 'pdf' | null {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.pdf')) return 'pdf';
  return null;
}

function deriveLabel(filename: string): string {
  const base = filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (base || 'policy snapshot').slice(0, MAX_LABEL_LENGTH);
}

function GuideCard({
  kind,
  title,
  description,
  code,
  filename,
  mime,
  copied,
  onCopy,
  onDownload,
}: {
  kind: 'json' | 'csv';
  title: string;
  description: string;
  code: string;
  filename: string;
  mime: string;
  copied: boolean;
  onCopy: () => void;
  onDownload: () => void;
}) {
  return (
    <section className="panel flex min-w-0 flex-col p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span
            className="flex h-9 w-11 shrink-0 items-center justify-center rounded-sm border border-line bg-canvas font-mono text-[9.5px] font-semibold tracking-[0.08em] text-ink-800"
            aria-hidden="true"
          >
            {kind.toUpperCase()}
          </span>
          <div>
            <h3 className="text-[15px] font-semibold tracking-[-0.015em] text-ink-950">{title}</h3>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-500">{description}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button variant="secondary" size="sm" onClick={onCopy}>
            {copied ? 'Copied' : 'Copy'}
          </Button>
          <Button variant="secondary" size="sm" onClick={onDownload} aria-label={`Download ${filename}`}>
            Download
          </Button>
        </div>
      </div>
      <pre className="code-block mt-4 max-h-[330px] flex-1 overflow-auto rounded border border-line bg-canvas p-4 text-[11.5px] leading-relaxed text-ink-700">
        <code>{code}</code>
      </pre>
      <div className="mt-3 font-mono text-[10.5px] text-ink-400">
        sample file · <span className="text-ink-500">{filename}</span> · {(mime.split('/')[1] ?? '').toUpperCase()}
      </div>
    </section>
  );
}

export function SnapshotsPage() {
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
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadRef = useRef<HTMLDivElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [label, setLabel] = useState('');
  const [labelTouched, setLabelTouched] = useState(false);
  const [format, setFormat] = useState<'auto' | 'json' | 'csv' | 'pdf'>('auto');
  const [dragActive, setDragActive] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastIngest, setLastIngest] = useState<IngestResponse | null>(null);
  const [demoSnapshots, setDemoSnapshots] = useState<Snapshot[] | null>(null);
  const [copied, setCopied] = useState<'json' | 'csv' | null>(null);

  // Support deep links such as /app/snapshots#upload from empty states and the top bar.
  useEffect(() => {
    if (window.location.hash === '#upload') {
      window.setTimeout(() => uploadRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    }
  }, []);

  const ingestMutation = useMutation({
    mutationFn: (input: { file: File; label: string; format?: 'json' | 'csv' | 'pdf' }) =>
      api.ingest(workspace.id, input),
    onSuccess: async (response) => {
      setLastIngest(response);
      setDemoSnapshots(null);
      setFormError(null);
      setFile(null);
      setLabel('');
      setLabelTouched(false);
      setFormat('auto');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await queryClient.invalidateQueries({ queryKey: ['snapshots', workspace.id] });
      selectSnapshot(response.snapshot.id);
      window.setTimeout(() => uploadRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    },
  });

  const demoMutation = useMutation({
    mutationFn: () => api.loadDemo(workspace.id),
    onSuccess: async (response) => {
      setDemoSnapshots(response.snapshots);
      setLastIngest(null);
      await queryClient.invalidateQueries({ queryKey: ['snapshots', workspace.id] });
      const newest = response.snapshots[0];
      if (newest) selectSnapshot(newest.id);
    },
  });

  const acceptFile = (candidate: File | null | undefined) => {
    if (!candidate) return;
    const kind = fileKind(candidate);
    if (!kind) {
      setFormError('Unsupported file type. Upload a .json, .csv or .pdf policy export.');
      return;
    }
    if (candidate.size === 0) {
      setFormError('That file is empty. Choose a policy export with at least one edge.');
      return;
    }
    if (candidate.size > MAX_UPLOAD_BYTES) {
      setFormError(`“${candidate.name}” is ${formatBytes(candidate.size)}. The maximum upload size is 5 MB.`);
      return;
    }
    setFormError(null);
    setFile(candidate);
    if (!labelTouched || label.trim() === '') {
      setLabel(deriveLabel(candidate.name));
    }
    if (format === 'auto') {
      // Leave auto-detection in place; it resolves the format from the file extension.
    } else if (format !== kind) {
      setFormat('auto');
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    acceptFile(event.dataTransfer.files?.[0]);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) {
      setFormError('Choose a JSON, CSV or PDF policy export first.');
      return;
    }
    const trimmed = label.trim();
    if (!trimmed) {
      setFormError('Add a label so you can recognise this snapshot later.');
      return;
    }
    if (trimmed.length > MAX_LABEL_LENGTH) {
      setFormError(`Labels can be at most ${MAX_LABEL_LENGTH} characters.`);
      return;
    }
    setFormError(null);
    setLastIngest(null);
    setDemoSnapshots(null);
    ingestMutation.mutate({
      file,
      label: trimmed,
      format: format === 'auto' ? undefined : format,
    });
  };

  const clearFile = () => {
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const copySample = async (kind: 'json' | 'csv') => {
    const text = kind === 'json' ? JSON_SAMPLE : CSV_SAMPLE;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied((current) => (current === kind ? null : current)), 1800);
    } catch {
      // Clipboard access was denied; users can still download the sample file.
    }
  };

  const handleLoadDemo = () => {
    setFormError(null);
    setLastIngest(null);
    demoMutation.mutate();
  };

  const activeSnapshot = snapshots.find((snapshot) => snapshot.id === selectedSnapshotId) ?? null;

  const header = (
    <PageHeader
      eyebrow={`Snapshots · ${workspace.name}`}
      title="Snapshots & ingest"
      description={
        canWriteWorkspace
          ? demoEnabled
            ? 'Upload JSON, CSV or PDF IAM exports, seed the enterprise demo, and choose which snapshot powers the overview, graph explorer and findings.'
            : 'Upload JSON, CSV or PDF IAM exports and choose which snapshot powers the overview, graph explorer and findings.'
          : 'Review the snapshots captured for this workspace, choose which one powers the overview, graph explorer and findings, and open its printable evidence pack.'
      }
      actions={
        activeSnapshot ? (
          <>
            <Link to="/app/evidence" className={buttonClass('secondary', 'sm')}>
              Evidence pack
            </Link>
            <Link to="/app/graph" className={buttonClass('secondary', 'sm')}>
              Open active snapshot in graph
            </Link>
          </>
        ) : undefined
      }
    />
  );

  if (snapshotsLoading && snapshots.length === 0) {
    return (
      <div className="space-y-5">
        {header}
        <LoadingBlock label="Loading snapshots…" />
      </div>
    );
  }

  if (snapshotsError && snapshots.length === 0) {
    return (
      <div className="space-y-5">
        {header}
        <ErrorBlock message={snapshotsError} onRetry={refetchSnapshots} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {header}

      {!canWriteWorkspace ? (
        <Notice tone="info" title="Read-only access">
          You are a viewer in this workspace, so uploads, demo datasets and connectors are managed by owners and
          editors. You can still inspect every snapshot and export evidence as CSV or print view.
        </Notice>
      ) : null}

      {/* Success banners */}
      {lastIngest ? (
        <section className="panel border-l-2 border-l-safe p-4 sm:p-5" role="status">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[14.5px] font-semibold tracking-[-0.015em] text-ink-950">
                  Snapshot “{lastIngest.snapshot.label}” ingested and analyzed
                </h2>
                <button
                  type="button"
                  onClick={() => setLastIngest(null)}
                  className="rounded-sm px-1.5 py-0.5 font-mono text-[11px] text-ink-400 transition-colors hover:bg-mist hover:text-ink-800"
                  aria-label="Dismiss ingest summary"
                >
                  ×
                </button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded border border-line bg-line sm:grid-cols-6">
                {[
                  { label: 'nodes', value: lastIngest.summary.totalNodes },
                  { label: 'edges', value: lastIngest.summary.totalEdges },
                  { label: 'critical escalation paths', value: lastIngest.summary.criticalEscalationPaths },
                  { label: 'high escalation paths', value: lastIngest.summary.highEscalationPaths },
                  { label: 'cycles', value: lastIngest.summary.cycles },
                  { label: 'shadow admins', value: lastIngest.summary.shadowAdmins },
                ].map((item) => (
                  <div key={item.label} className="min-w-0 bg-paper px-2.5 py-2">
                    <div className="font-mono text-[15px] font-semibold leading-none text-ink-950">
                      {item.value}
                    </div>
                    <div className="mt-1.5 text-[10.5px] leading-tight text-ink-400">{item.label}</div>
                  </div>
                ))}
              </div>
              {lastIngest.warnings.length > 0 ? (
                <div className="mt-3 rounded border border-line border-l-2 border-l-ink-600 bg-canvas p-3">
                  <div className="text-[12px] font-medium text-ink-900">
                    {pluralize(lastIngest.warnings.length, 'import warning')}
                  </div>
                  <ul className="mt-1.5 list-inside list-disc space-y-1 text-[12px] leading-relaxed text-ink-600">
                    {lastIngest.warnings.slice(0, 8).map((warning, index) => (
                      <li key={index}>{warning}</li>
                    ))}
                  </ul>
                  {lastIngest.warnings.length > 8 ? (
                    <div className="mt-1.5 text-[11.5px] text-ink-500">
                      …and {lastIngest.warnings.length - 8} more warnings.
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link to="/app" className={buttonClass('primary', 'sm')}>
                  Open overview
                </Link>
                <Link to="/app/graph" className={buttonClass('secondary', 'sm')}>
                  Explore graph
                </Link>
                <Link to="/app/findings" className={buttonClass('secondary', 'sm')}>
                  View findings
                </Link>
                <span className="font-mono text-[10.5px] text-ink-400">Now set as the active snapshot.</span>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {demoSnapshots && demoSnapshots.length > 0 ? (
        <section className="panel border-l-2 border-l-safe p-4 sm:p-5" role="status">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[14.5px] font-semibold tracking-[-0.015em] text-ink-950">
                  Enterprise demo loaded — {pluralize(demoSnapshots.length, 'snapshot')} added
                </h2>
                <button
                  type="button"
                  onClick={() => setDemoSnapshots(null)}
                  className="rounded-sm px-1.5 py-0.5 font-mono text-[11px] text-ink-400 transition-colors hover:bg-mist hover:text-ink-800"
                  aria-label="Dismiss demo summary"
                >
                  ×
                </button>
              </div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-500">
                {demoSnapshots.map((snapshot) => snapshot.label).join(' and ')} were ingested from the Northwind
                Logistics dataset. {demoSnapshots[0]?.label ?? 'The newest snapshot'} is now active.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link to="/app" className={buttonClass('primary', 'sm')}>
                  Open overview
                </Link>
                <Link to="/app/drift" className={buttonClass('secondary', 'sm')}>
                  Compare drift
                </Link>
                <Link to="/app/graph" className={buttonClass('secondary', 'sm')}>
                  Explore graph
                </Link>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {canWriteWorkspace && snapshots.length === 0 ? (
        <Notice tone="info" title="No snapshots in this workspace yet">
          {demoEnabled
            ? 'Start with the enterprise demo on the right to explore every feature instantly, or upload your own JSON, CSV or PDF export on the left.'
            : 'Upload a JSON, CSV or PDF export to create and analyze your first snapshot.'}
        </Notice>
      ) : null}

      {canWriteWorkspace ? (
      <div className="grid items-start gap-5 lg:grid-cols-12">
        {/* Upload */}
        <section
          ref={uploadRef}
          id="upload"
          className={cn('panel scroll-mt-24 p-5 sm:p-6', demoEnabled ? 'lg:col-span-7' : 'lg:col-span-12')}
        >
          <div className="border-b border-line pb-4">
            <div className="eyebrow">Ingest</div>
            <h2 className="mt-1.5 text-[17px] font-semibold tracking-[-0.02em] text-ink-950">
              Upload a policy snapshot
            </h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-500">
              JSON graph export, edge-centric CSV or a text-based PDF containing either. Every node and edge is
              validated, stored as a new snapshot and analyzed immediately.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.csv,.pdf,application/json,text/csv,application/pdf"
              className="sr-only"
              onChange={(event) => acceptFile(event.target.files?.[0])}
              tabIndex={-1}
            />

            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(event) => {
                event.preventDefault();
                setDragActive(true);
              }}
              onDragEnter={(event) => {
                event.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={(event) => {
                event.preventDefault();
                setDragActive(false);
              }}
              onDrop={handleDrop}
              className={cn(
                'relative flex min-h-[168px] cursor-pointer flex-col items-center justify-center rounded border border-dashed px-4 py-6 text-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 focus-visible:ring-offset-paper',
                dragActive
                  ? 'border-accent-500 bg-accent-50'
                  : file
                    ? 'border-line-strong bg-canvas hover:border-ink-400'
                    : 'border-line-strong bg-canvas hover:border-ink-400 hover:bg-mist/60',
              )}
            >
              {file ? (
                <>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-400">
                    Selected · {fileKind(file)?.toUpperCase() ?? 'AUTO'}
                  </span>
                  <div className="mt-2 max-w-full truncate text-[13.5px] font-medium text-ink-950">{file.name}</div>
                  <div className="mt-1 font-mono text-[11px] text-ink-400">
                    {formatBytes(file.size)} · click or drop to replace
                  </div>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      clearFile();
                    }}
                    className="absolute right-3 top-3 rounded-sm border border-line bg-paper px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.06em] text-ink-500 transition-colors hover:border-line-strong hover:text-ink-950"
                    aria-label="Remove selected file"
                  >
                    Remove
                  </button>
                </>
              ) : (
                <>
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-400">
                    Drop or browse
                  </span>
                  <div className="mt-2 text-[13.5px] font-medium text-ink-950">
                    Drop a <span className="font-mono text-[12px] text-ink-900">.json</span>,{' '}
                    <span className="font-mono text-[12px] text-ink-900">.csv</span> or{' '}
                    <span className="font-mono text-[12px] text-ink-900">.pdf</span> export here
                  </div>
                  <div className="mt-1 text-[12px] text-ink-400">or click to browse · up to 5 MB</div>
                </>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_150px]">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="snapshot-label" className="text-[12.5px] font-medium text-ink-800">
                    Snapshot label
                  </label>
                  <span
                    className={cn(
                      'font-mono text-[10.5px]',
                      label.length > MAX_LABEL_LENGTH ? 'text-critical' : 'text-ink-400',
                    )}
                  >
                    {label.length}/{MAX_LABEL_LENGTH}
                  </span>
                </div>
                <input
                  id="snapshot-label"
                  type="text"
                  value={label}
                  maxLength={MAX_LABEL_LENGTH + 20}
                  placeholder="e.g. prod-2026-12-27 (post-change)"
                  onChange={(event) => {
                    setLabel(event.target.value);
                    setLabelTouched(true);
                  }}
                  className={cn(inputClass, 'h-11 py-0')}
                />
              </div>
              <div>
                <label htmlFor="snapshot-format" className="mb-1.5 block text-[12.5px] font-medium text-ink-800">
                  Format
                </label>
                <select
                  id="snapshot-format"
                  value={format}
                  onChange={(event) => setFormat(event.target.value as 'auto' | 'json' | 'csv' | 'pdf')}
                  className={cn(inputClass, 'h-11 cursor-pointer appearance-none py-0 pr-8')}
                >
                  <option value="auto">Auto-detect</option>
                  <option value="json">JSON</option>
                  <option value="csv">CSV</option>
                  <option value="pdf">PDF</option>
                </select>
              </div>
            </div>

            {formError || ingestMutation.isError ? (
              <Notice tone="error">{formError ?? errorMessage(ingestMutation.error)}</Notice>
            ) : null}

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" size="lg" loading={ingestMutation.isPending}>
                {ingestMutation.isPending ? 'Ingesting & analyzing…' : 'Ingest & analyze snapshot'}
              </Button>
              <span className="text-[11.5px] leading-relaxed text-ink-400">
                Up to 2,000 nodes and 8,000 edges. Unknown endpoints are auto-created with warnings; duplicate edges
                are skipped.
              </span>
            </div>
          </form>
        </section>

        {/* Demo */}
        {demoEnabled ? (
        <section className="panel relative overflow-hidden p-5 sm:p-6 lg:col-span-5">
          <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
            <div className="eyebrow">Enterprise demo dataset</div>
            <span className="rounded-sm border border-line bg-canvas px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.08em] text-ink-700">
              60 nodes
            </span>
          </div>
          <h2 className="mt-4 text-[19px] font-semibold tracking-[-0.025em] text-ink-950">
            Northwind Logistics · Cloud IAM
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-500">
            Two snapshots — a baseline and a post-change export — with 14 identities, 8 groups, 11 roles, 11 policies
            and 16 resources. Built to tell a complete drift story.
          </p>

          <ul className="mt-4 border-t border-line text-[12.5px]">
            {[
              { index: '01', text: '+20 new critical escalation paths after 3 added edges' },
              { index: '02', text: '1 circular inheritance loop resolved by removing a single edge' },
              { index: '03', text: '9 shadow admins and 110 persisting findings across snapshots' },
            ].map((item) => (
              <li key={item.text} className="flex items-start gap-3 border-b border-line py-2.5 text-ink-700">
                <span className="font-mono text-[10px] leading-5 text-ink-400">{item.index}</span>
                {item.text}
              </li>
            ))}
          </ul>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button loading={demoMutation.isPending} onClick={handleLoadDemo}>
              {demoMutation.isPending ? 'Seeding demo snapshots…' : 'Load demo snapshots into workspace'}
            </Button>
          </div>
          <p className="mt-2.5 text-[11.5px] leading-relaxed text-ink-400">
            Adds a fresh baseline + post-change pair to <span className="text-ink-500">{workspace.name}</span> — even
            if the workspace already has data. Nothing existing is modified.
          </p>
          {demoMutation.isError ? (
            <Notice tone="error" className="mt-3">
              {errorMessage(demoMutation.error)}
            </Notice>
          ) : null}
        </section>
        ) : null}
      </div>
      ) : null}

      {/* Snapshot list */}
      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink-950">
              Snapshots in this workspace
            </h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-500">
              Newest first. The active snapshot drives the overview, graph explorer, findings, evidence pack and top-bar
              selector.
            </p>
          </div>
          <span className="rounded-sm border border-line bg-canvas px-2.5 py-1 font-mono text-[10.5px] text-ink-700">
            {pluralize(snapshots.length, 'snapshot')}
          </span>
        </div>

        {snapshots.length === 0 ? (
          <EmptyState
            title="No snapshots stored yet"
            description={
              canWriteWorkspace
                ? demoEnabled
                  ? 'Load the enterprise demo or upload a JSON/CSV/PDF export above — it will show up here within a second.'
                  : 'Upload a JSON/CSV/PDF export above — it will show up here within a second.'
                : 'No snapshots have been added to this workspace yet. An owner or editor can upload an export, load the demo dataset or sync a connector.'
            }
            className="mt-5 border-0 bg-transparent py-8"
          />
        ) : (
          <div className="mt-5">
            <div className="mb-2 hidden gap-3 border-b border-line px-3 pb-2 font-mono text-[9.5px] uppercase tracking-[0.16em] text-ink-400 md:grid md:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)_56px_56px_84px_auto]">
              <span>Snapshot</span>
              <span>Source</span>
              <span className="text-right">Nodes</span>
              <span className="text-right">Edges</span>
              <span>ID</span>
              <span className="w-[244px] text-right">Actions</span>
            </div>
            <div className="space-y-1.5">
              {snapshots.map((snapshot) => {
                const active = snapshot.id === selectedSnapshotId;
                return (
                  <div
                    key={snapshot.id}
                    className={cn(
                      'flex flex-col gap-3 rounded border px-3.5 py-3 transition-colors md:grid md:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)_56px_56px_84px_auto] md:items-center md:gap-3',
                      active
                        ? 'border-ink-400 bg-raised'
                        : 'border-line bg-paper hover:border-line-strong',
                    )}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <button
                        type="button"
                        onClick={() => selectSnapshot(snapshot.id)}
                        className={cn(
                          'relative mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border transition-colors',
                          active
                            ? 'border-accent-600 bg-accent-600'
                            : 'border-ink-300 bg-paper hover:border-ink-600',
                        )}
                        aria-label={active ? `${snapshot.label} is the active snapshot` : `Set ${snapshot.label} as active snapshot`}
                        aria-pressed={active}
                        title={active ? 'Active snapshot' : 'Set as active snapshot'}
                      >
                        {active ? (
                          <span className="h-1.5 w-1.5 rounded-[1px] bg-paper" aria-hidden="true" />
                        ) : null}
                      </button>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => selectSnapshot(snapshot.id)}
                            className="truncate text-left text-[13.5px] font-medium text-ink-950 hover:underline hover:decoration-line-strong hover:underline-offset-2"
                          >
                            {snapshot.label}
                          </button>
                          {active ? (
                            <span className="shrink-0 rounded-sm bg-ink-950 px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase tracking-[0.08em] text-paper">
                              Active
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-ink-400">
                          {formatDate(snapshot.createdAt)} · {timeAgo(snapshot.createdAt)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 md:contents">
                      <div className="md:min-w-0">
                        <SourceBadge source={snapshot.source} />
                      </div>
                      <div className="font-mono text-[12px] text-ink-700 md:text-right">
                        <span className="text-ink-400 md:hidden">nodes </span>
                        {snapshot.totalNodes}
                      </div>
                      <div className="font-mono text-[12px] text-ink-700 md:text-right">
                        <span className="text-ink-400 md:hidden">edges </span>
                        {snapshot.totalEdges}
                      </div>
                      <div className="font-mono text-[10.5px] text-ink-400" title={snapshot.id}>
                        {snapshot.id.slice(0, 8)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {!active ? (
                        <Button variant="secondary" size="sm" onClick={() => selectSnapshot(snapshot.id)}>
                          Set active
                        </Button>
                      ) : null}
                      <Link
                        to="/app/graph"
                        onClick={() => selectSnapshot(snapshot.id)}
                        className={buttonClass('ghost', 'sm', 'px-2.5')}
                        title="Open in graph explorer"
                      >
                        Graph →
                      </Link>
                      <Link
                        to="/app/evidence"
                        onClick={() => selectSnapshot(snapshot.id)}
                        className={buttonClass('ghost', 'sm', 'px-2.5')}
                        title="Open evidence pack for this snapshot"
                      >
                        Evidence →
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Format guide */}
      {canWriteWorkspace ? (
      <div className="space-y-4">
        <div>
          <div className="eyebrow">Ingest formats</div>
          <h2 className="mt-1.5 text-[22px] font-semibold tracking-[-0.025em] text-ink-950">
            Two ways to describe an access graph
          </h2>
          <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-ink-500">
            JSON declares nodes and edges explicitly. CSV is edge-centric: every row is one edge, with optional columns
            to declare each endpoint’s type, sensitivity and label. Text-based PDFs can contain either export format;
            scanned or password-protected PDFs are not supported.
          </p>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <GuideCard
            kind="json"
            title="JSON graph export"
            description="Top-level nodes[] and edges[]. Aliases are accepted: externalId for id, nodeType for type, from/to for edge source/target."
            code={JSON_SAMPLE}
            filename="policy-sample.json"
            mime="application/json"
            copied={copied === 'json'}
            onCopy={() => void copySample('json')}
            onDownload={() => downloadTextFile('policy-sample.json', JSON_SAMPLE, 'application/json')}
          />
          <GuideCard
            kind="csv"
            title="CSV edge list"
            description="Required columns: source, target, edge_type. Optional node columns let you set metadata once per endpoint."
            code={CSV_SAMPLE}
            filename="policy-sample.csv"
            mime="text/csv"
            copied={copied === 'csv'}
            onCopy={() => void copySample('csv')}
            onDownload={() => downloadTextFile('policy-sample.csv', CSV_SAMPLE, 'text/csv')}
          />
        </div>

        <section className="panel p-5 sm:p-6">
          <h3 className="text-[14.5px] font-semibold tracking-[-0.015em] text-ink-950">
            Field reference & validation rules
          </h3>
          <div className="mt-4 grid gap-5 border-t border-line pt-4 md:grid-cols-3">
            <div>
              <div className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-ink-400">Node types</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {NODE_TYPE_ORDER.map((type) => (
                  <span
                    key={type}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-canvas px-2 py-0.5 font-mono text-[10px] text-ink-700"
                    title={NODE_TYPE_META[type].label}
                  >
                    <span className="font-semibold text-ink-950">{NODE_TYPE_META[type].code}</span>
                    {type}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-ink-400">
                Omit a type only when the id has a typed prefix:{' '}
                <span className="font-mono text-ink-500">user:</span>,{' '}
                <span className="font-mono text-ink-500">group:</span>,{' '}
                <span className="font-mono text-ink-500">role:</span>,{' '}
                <span className="font-mono text-ink-500">policy:</span> or{' '}
                <span className="font-mono text-ink-500">resource:</span>.
              </p>
            </div>
            <div>
              <div className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-ink-400">Sensitivities</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {SENSITIVITY_ORDER.map((sensitivity) => (
                  <span
                    key={sensitivity}
                    className={cn(
                      'rounded-sm border px-2 py-0.5 font-mono text-[10px]',
                      SENSITIVITY_META[sensitivity].badgeClass,
                    )}
                  >
                    {sensitivity}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-ink-400">
                Defaults to <span className="font-mono text-ink-500">LOW</span>. Escalation targets are ROLE or
                RESOURCE nodes that are HIGH or CRITICAL; POLICY nodes are never endpoints.
              </p>
            </div>
            <div>
              <div className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-ink-400">Edge types</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {EDGE_TYPE_ORDER.map((type) => (
                  <span
                    key={type}
                    className="rounded-sm border border-line bg-canvas px-2 py-0.5 font-mono text-[10px] text-ink-700"
                    title={EDGE_TYPE_LABEL[type]}
                  >
                    {type}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-ink-400">
                Ids are trimmed, max 160 chars, and cannot contain whitespace. Edge types are case-insensitive in
                uploads. Duplicate edges are skipped with a warning.
              </p>
            </div>
          </div>
        </section>
      </div>
      ) : null}
    </div>
  );
}
