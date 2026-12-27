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
  ArrowUpRight,
  Check,
  Copy,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  GitCompareArrows,
  Network,
  ShieldAlert,
  Sparkles,
  TriangleAlert,
  UploadCloud,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  Button,
  EmptyState,
  Notice,
  PageHeader,
  SourceBadge,
  buttonClass,
  inputClass,
} from '../components/ui';
import { api } from '../lib/api';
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

function fileKind(file: File): 'json' | 'csv' | null {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.csv')) return 'csv';
  return null;
}

function deriveLabel(filename: string): string {
  const base = filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (base || 'policy snapshot').slice(0, MAX_LABEL_LENGTH);
}

function GuideCard({
  icon: Icon,
  title,
  description,
  code,
  filename,
  mime,
  copied,
  onCopy,
  onDownload,
  accent,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  code: string;
  filename: string;
  mime: string;
  copied: boolean;
  onCopy: () => void;
  onDownload: () => void;
  accent: string;
}) {
  return (
    <section className="panel flex min-w-0 flex-col p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.06]"
            style={{ backgroundColor: `${accent}1a`, color: accent }}
          >
            <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-[15px] font-semibold tracking-tight text-white">{title}</h3>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-slate-500">{description}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button variant="secondary" size="sm" icon={copied ? Check : Copy} onClick={onCopy}>
            {copied ? 'Copied' : 'Copy'}
          </Button>
          <Button variant="secondary" size="sm" icon={Download} onClick={onDownload} aria-label={`Download ${filename}`}>
            Download
          </Button>
        </div>
      </div>
      <pre className="code-block mt-4 max-h-[330px] flex-1 overflow-auto rounded-xl border border-white/[0.06] bg-ink-950/80 p-4 text-[11.5px] leading-relaxed text-slate-300">
        <code>{code}</code>
      </pre>
      <div className="mt-3 font-mono text-[10.5px] text-slate-600">
        sample file · <span className="text-slate-400">{filename}</span> · {(mime.split('/')[1] ?? '').toUpperCase()}
      </div>
    </section>
  );
}

export function SnapshotsPage() {
  const { workspace, snapshots, selectedSnapshotId, selectSnapshot } = useShell();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadRef = useRef<HTMLDivElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [label, setLabel] = useState('');
  const [labelTouched, setLabelTouched] = useState(false);
  const [format, setFormat] = useState<'auto' | 'json' | 'csv'>('auto');
  const [dragActive, setDragActive] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastIngest, setLastIngest] = useState<IngestResponse | null>(null);
  const [demoSnapshots, setDemoSnapshots] = useState<Snapshot[] | null>(null);
  const [copied, setCopied] = useState<'json' | 'csv' | null>(null);

  // Support deep links like /app/snapshots#upload (from empty states and the top bar).
  useEffect(() => {
    if (window.location.hash === '#upload') {
      window.setTimeout(() => uploadRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    }
  }, []);

  const ingestMutation = useMutation({
    mutationFn: (input: { file: File; label: string; format?: 'json' | 'csv' }) =>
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
      setFormError('Unsupported file type. Upload a .json or .csv policy export.');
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
      // Keep auto-detect, which already resolves from the extension.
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
      setFormError('Choose a JSON or CSV policy export first.');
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
      // Clipboard permission denied — downloading the sample still works.
    }
  };

  const handleLoadDemo = () => {
    setFormError(null);
    setLastIngest(null);
    demoMutation.mutate();
  };

  const activeSnapshot = snapshots.find((snapshot) => snapshot.id === selectedSnapshotId) ?? null;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`Snapshots · ${workspace.name}`}
        title="Snapshots & ingest"
        description="Upload JSON or CSV IAM exports, seed the enterprise demo, and choose which snapshot powers the overview, graph explorer and findings."
        actions={
          activeSnapshot ? (
            <Link to="/app/graph" className={buttonClass('secondary', 'sm')}>
              <Network className="h-3.5 w-3.5" aria-hidden="true" />
              Open active snapshot in graph
            </Link>
          ) : undefined
        }
      />

      {/* Success banners */}
      {lastIngest ? (
        <section className="panel border-emerald-400/25 bg-emerald-500/[0.035] p-4 sm:p-5" role="status">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/10 text-emerald-300">
              <Check className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[14.5px] font-semibold text-emerald-50">
                  Snapshot “{lastIngest.snapshot.label}” ingested and analyzed
                </h2>
                <button
                  type="button"
                  onClick={() => setLastIngest(null)}
                  className="rounded-md p-1 text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200"
                  aria-label="Dismiss ingest summary"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-2 text-[11.5px]">
                {[
                  { label: 'nodes', value: lastIngest.summary.totalNodes },
                  { label: 'edges', value: lastIngest.summary.totalEdges },
                  { label: 'critical escalation paths', value: lastIngest.summary.criticalEscalationPaths, tone: 'rose' },
                  { label: 'high escalation paths', value: lastIngest.summary.highEscalationPaths, tone: 'orange' },
                  { label: 'cycles', value: lastIngest.summary.cycles, tone: 'amber' },
                  { label: 'shadow admins', value: lastIngest.summary.shadowAdmins, tone: 'violet' },
                ].map((item) => (
                  <span
                    key={item.label}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 font-mono',
                      item.tone === 'rose'
                        ? 'border-rose-400/20 bg-rose-500/[0.07] text-rose-200'
                        : item.tone === 'violet'
                          ? 'border-violet-400/20 bg-violet-500/[0.07] text-violet-200'
                          : item.tone
                            ? 'border-amber-400/20 bg-amber-500/[0.07] text-amber-200'
                            : 'border-white/[0.07] bg-white/[0.03] text-slate-300',
                    )}
                  >
                    <span className="font-semibold">{item.value}</span>
                    <span className="font-sans text-slate-400">{item.label}</span>
                  </span>
                ))}
              </div>
              {lastIngest.warnings.length > 0 ? (
                <div className="mt-3 rounded-xl border border-amber-400/20 bg-amber-500/[0.05] p-3">
                  <div className="flex items-center gap-2 text-[12px] font-medium text-amber-200">
                    <TriangleAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    {pluralize(lastIngest.warnings.length, 'import warning')}
                  </div>
                  <ul className="mt-1.5 list-inside list-disc space-y-1 text-[12px] leading-relaxed text-amber-100/80">
                    {lastIngest.warnings.slice(0, 8).map((warning, index) => (
                      <li key={index}>{warning}</li>
                    ))}
                  </ul>
                  {lastIngest.warnings.length > 8 ? (
                    <div className="mt-1.5 text-[11.5px] text-amber-100/60">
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
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  View findings
                </Link>
                <span className="text-[11.5px] text-slate-500">Now set as the active snapshot.</span>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {demoSnapshots && demoSnapshots.length > 0 ? (
        <section className="panel border-violet-400/25 bg-violet-500/[0.035] p-4 sm:p-5" role="status">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-violet-400/25 bg-violet-500/10 text-violet-300">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[14.5px] font-semibold text-violet-50">
                  Enterprise demo loaded — {pluralize(demoSnapshots.length, 'snapshot')} added
                </h2>
                <button
                  type="button"
                  onClick={() => setDemoSnapshots(null)}
                  className="rounded-md p-1 text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200"
                  aria-label="Dismiss demo summary"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-400">
                {demoSnapshots.map((snapshot) => snapshot.label).join(' and ')} were ingested from the Northwind
                Logistics dataset. {demoSnapshots[0]?.label ?? 'The newest snapshot'} is now active.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link to="/app" className={buttonClass('primary', 'sm')}>
                  Open overview
                </Link>
                <Link to="/app/drift" className={buttonClass('secondary', 'sm')}>
                  <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
                  Compare drift
                </Link>
                <Link to="/app/graph" className={buttonClass('secondary', 'sm')}>
                  <Network className="h-3.5 w-3.5" aria-hidden="true" />
                  Explore graph
                </Link>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {snapshots.length === 0 ? (
        <Notice tone="info" title="No snapshots in this workspace yet">
          Start with the enterprise demo on the right to explore every feature instantly, or upload your own JSON or
          CSV export on the left.
        </Notice>
      ) : null}

      <div className="grid items-start gap-5 lg:grid-cols-12">
        {/* Upload */}
        <section ref={uploadRef} id="upload" className="panel scroll-mt-24 p-5 sm:p-6 lg:col-span-7">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent-400/20 bg-accent-400/10 text-accent-300">
              <UploadCloud className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold tracking-tight text-white">Upload a policy snapshot</h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-slate-500">
                JSON graph export or edge-centric CSV. Every node and edge is validated, stored as a new snapshot and
                analyzed immediately.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.csv,application/json,text/csv"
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
                'relative flex min-h-[168px] cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-6 text-center outline-none transition',
                dragActive
                  ? 'border-accent-400/70 bg-accent-400/[0.08] shadow-glow'
                  : file
                    ? 'border-accent-400/35 bg-accent-400/[0.04] hover:border-accent-400/55'
                    : 'border-white/15 bg-ink-900/40 hover:border-accent-400/40 hover:bg-ink-900/70',
              )}
            >
              {file ? (
                <>
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-accent-400/25 bg-accent-400/10 text-accent-300">
                    {fileKind(file) === 'csv' ? (
                      <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <FileJson className="h-5 w-5" aria-hidden="true" />
                    )}
                  </span>
                  <div className="mt-3 max-w-full truncate text-[13.5px] font-medium text-slate-100">{file.name}</div>
                  <div className="mt-1 font-mono text-[11px] text-slate-500">
                    {formatBytes(file.size)} · {fileKind(file)?.toUpperCase() ?? 'AUTO'} · click or drop to replace
                  </div>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      clearFile();
                    }}
                    className="absolute right-3 top-3 rounded-lg border border-white/10 bg-ink-900/80 p-1.5 text-slate-400 transition hover:border-rose-400/30 hover:text-rose-200"
                    aria-label="Remove selected file"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </>
              ) : (
                <>
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.04] text-slate-300">
                    <UploadCloud className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="mt-3 text-[13.5px] font-medium text-slate-100">
                    Drop a <span className="text-accent-200">.json</span> or <span className="text-accent-200">.csv</span>{' '}
                    export here
                  </div>
                  <div className="mt-1 text-[12px] text-slate-500">or click to browse · up to 5 MB</div>
                </>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_150px]">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="snapshot-label" className="text-[12.5px] font-medium text-slate-300">
                    Snapshot label
                  </label>
                  <span
                    className={cn(
                      'font-mono text-[10.5px]',
                      label.length > MAX_LABEL_LENGTH ? 'text-rose-300' : 'text-slate-600',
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
                <label htmlFor="snapshot-format" className="mb-1.5 block text-[12.5px] font-medium text-slate-300">
                  Format
                </label>
                <select
                  id="snapshot-format"
                  value={format}
                  onChange={(event) => setFormat(event.target.value as 'auto' | 'json' | 'csv')}
                  className={cn(inputClass, 'h-11 cursor-pointer appearance-none py-0 pr-8')}
                >
                  <option value="auto">Auto-detect</option>
                  <option value="json">JSON</option>
                  <option value="csv">CSV</option>
                </select>
              </div>
            </div>

            {formError || ingestMutation.isError ? (
              <Notice tone="error">{formError ?? errorMessage(ingestMutation.error)}</Notice>
            ) : null}

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" size="lg" icon={UploadCloud} loading={ingestMutation.isPending}>
                {ingestMutation.isPending ? 'Ingesting & analyzing…' : 'Ingest & analyze snapshot'}
              </Button>
              <span className="text-[11.5px] leading-relaxed text-slate-500">
                Up to 2,000 nodes and 8,000 edges. Unknown endpoints are auto-created with warnings; duplicate edges
                are skipped.
              </span>
            </div>
          </form>
        </section>

        {/* Demo */}
        <section className="panel relative overflow-hidden p-5 sm:p-6 lg:col-span-5">
          <div className="dot-grid pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />
          <div
            className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-violet-500/[0.12] blur-3xl"
            aria-hidden="true"
          />
          <div className="relative">
            <div className="flex items-start justify-between gap-3">
              <div className="eyebrow">Enterprise demo dataset</div>
              <span className="rounded-full border border-violet-400/25 bg-violet-500/10 px-2 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-wider text-violet-200">
                60 nodes
              </span>
            </div>
            <h2 className="mt-2 text-[19px] font-semibold tracking-tight text-white">
              Northwind Logistics · Cloud IAM
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-slate-400">
              Two snapshots — a baseline and a post-change export — with 14 identities, 8 groups, 11 roles, 11 policies
              and 16 resources. Built to tell a complete drift story.
            </p>

            <ul className="mt-4 space-y-2 text-[12.5px]">
              {[
                { color: '#fb7185', text: '+20 new critical escalation paths after 3 added edges' },
                { color: '#34d399', text: '1 circular inheritance loop resolved by removing a single edge' },
                { color: '#a78bfa', text: '9 shadow admins and 110 persisting findings across snapshots' },
              ].map((item) => (
                <li key={item.text} className="flex items-start gap-2.5 text-slate-300">
                  <span
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  {item.text}
                </li>
              ))}
            </ul>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button icon={Sparkles} loading={demoMutation.isPending} onClick={handleLoadDemo}>
                {demoMutation.isPending ? 'Seeding demo snapshots…' : 'Load demo snapshots into workspace'}
              </Button>
            </div>
            <p className="mt-2.5 text-[11.5px] leading-relaxed text-slate-500">
              Adds a fresh baseline + post-change pair to <span className="text-slate-400">{workspace.name}</span> — even
              if the workspace already has data. Nothing existing is modified.
            </p>
            {demoMutation.isError ? (
              <Notice tone="error" className="mt-3">
                {errorMessage(demoMutation.error)}
              </Notice>
            ) : null}
          </div>
        </section>
      </div>

      {/* Snapshot list */}
      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight text-white">Snapshots in this workspace</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-slate-500">
              Newest first. The active snapshot drives the overview, graph explorer, findings and top-bar selector.
            </p>
          </div>
          <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 font-mono text-[11px] text-slate-300">
            {pluralize(snapshots.length, 'snapshot')}
          </span>
        </div>

        {snapshots.length === 0 ? (
          <EmptyState
            icon={Database}
            title="No snapshots stored yet"
            description="Load the enterprise demo or upload a JSON/CSV export above — it will show up here within a second."
            className="mt-5 border-0 bg-transparent py-8 shadow-none"
          />
        ) : (
          <div className="mt-5">
            <div className="mb-2 hidden gap-3 px-3 font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-600 md:grid md:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)_56px_56px_84px_auto]">
              <span>Snapshot</span>
              <span>Source</span>
              <span className="text-right">Nodes</span>
              <span className="text-right">Edges</span>
              <span>ID</span>
              <span className="w-[164px] text-right">Actions</span>
            </div>
            <div className="space-y-2">
              {snapshots.map((snapshot) => {
                const active = snapshot.id === selectedSnapshotId;
                return (
                  <div
                    key={snapshot.id}
                    className={cn(
                      'flex flex-col gap-3 rounded-xl border px-3.5 py-3 transition md:grid md:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)_56px_56px_84px_auto] md:items-center md:gap-3',
                      active
                        ? 'border-accent-400/35 bg-accent-400/[0.055]'
                        : 'border-white/[0.055] bg-white/[0.02] hover:border-white/[0.12] hover:bg-white/[0.035]',
                    )}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <button
                        type="button"
                        onClick={() => selectSnapshot(snapshot.id)}
                        className={cn(
                          'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition',
                          active
                            ? 'border-accent-400 bg-accent-400/15'
                            : 'border-slate-600 hover:border-accent-400/60',
                        )}
                        aria-label={active ? `${snapshot.label} is the active snapshot` : `Set ${snapshot.label} as active snapshot`}
                        aria-pressed={active}
                        title={active ? 'Active snapshot' : 'Set as active snapshot'}
                      >
                        {active ? <span className="h-2 w-2 rounded-full bg-accent-300" /> : null}
                      </button>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => selectSnapshot(snapshot.id)}
                            className="truncate text-left text-[13.5px] font-medium text-slate-100 hover:text-white"
                          >
                            {snapshot.label}
                          </button>
                          {active ? (
                            <span className="shrink-0 rounded-full border border-accent-400/30 bg-accent-400/10 px-2 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-wider text-accent-200">
                              Active
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-slate-500">
                          {formatDate(snapshot.createdAt)} · {timeAgo(snapshot.createdAt)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 md:contents">
                      <div className="md:min-w-0">
                        <SourceBadge source={snapshot.source} />
                      </div>
                      <div className="font-mono text-[12px] text-slate-300 md:text-right">
                        <span className="text-slate-500 md:hidden">nodes </span>
                        {snapshot.totalNodes}
                      </div>
                      <div className="font-mono text-[12px] text-slate-300 md:text-right">
                        <span className="text-slate-500 md:hidden">edges </span>
                        {snapshot.totalEdges}
                      </div>
                      <div className="font-mono text-[10.5px] text-slate-600" title={snapshot.id}>
                        {snapshot.id.slice(0, 8)}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-1.5">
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
                        <Network className="h-3.5 w-3.5" aria-hidden="true" />
                        Graph
                        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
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
      <div className="space-y-4">
        <div>
          <div className="eyebrow">Ingest formats</div>
          <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-white">Two ways to describe an access graph</h2>
          <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-slate-400">
            JSON declares nodes and edges explicitly. CSV is edge-centric: every row is one edge, with optional columns
            to declare each endpoint’s type, sensitivity and label.
          </p>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <GuideCard
            icon={FileJson}
            title="JSON graph export"
            description="Top-level nodes[] and edges[]. Aliases are accepted: externalId for id, nodeType for type, from/to for edge source/target."
            code={JSON_SAMPLE}
            filename="policy-sample.json"
            mime="application/json"
            accent="#22d3ee"
            copied={copied === 'json'}
            onCopy={() => void copySample('json')}
            onDownload={() => downloadTextFile('policy-sample.json', JSON_SAMPLE, 'application/json')}
          />
          <GuideCard
            icon={FileSpreadsheet}
            title="CSV edge list"
            description="Required columns: source, target, edge_type. Optional node columns let you set metadata once per endpoint."
            code={CSV_SAMPLE}
            filename="policy-sample.csv"
            mime="text/csv"
            accent="#34d399"
            copied={copied === 'csv'}
            onCopy={() => void copySample('csv')}
            onDownload={() => downloadTextFile('policy-sample.csv', CSV_SAMPLE, 'text/csv')}
          />
        </div>

        <section className="panel p-5 sm:p-6">
          <h3 className="text-[14.5px] font-semibold tracking-tight text-white">Field reference & validation rules</h3>
          <div className="mt-4 grid gap-5 md:grid-cols-3">
            <div>
              <div className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">Node types</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {NODE_TYPE_ORDER.map((type) => (
                  <span
                    key={type}
                    className="rounded-md border px-2 py-0.5 font-mono text-[10px]"
                    style={{
                      color: NODE_TYPE_META[type].color,
                      backgroundColor: NODE_TYPE_META[type].soft,
                      borderColor: `${NODE_TYPE_META[type].color}33`,
                    }}
                    title={NODE_TYPE_META[type].label}
                  >
                    {type}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-slate-500">
                Omit a type only when the id has a typed prefix:{' '}
                <span className="font-mono text-slate-400">user:</span>,{' '}
                <span className="font-mono text-slate-400">group:</span>,{' '}
                <span className="font-mono text-slate-400">role:</span>,{' '}
                <span className="font-mono text-slate-400">policy:</span> or{' '}
                <span className="font-mono text-slate-400">resource:</span>.
              </p>
            </div>
            <div>
              <div className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">Sensitivities</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {SENSITIVITY_ORDER.map((sensitivity) => (
                  <span
                    key={sensitivity}
                    className={cn(
                      'rounded-md border px-2 py-0.5 font-mono text-[10px]',
                      SENSITIVITY_META[sensitivity].badgeClass,
                    )}
                  >
                    {sensitivity}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-slate-500">
                Defaults to <span className="font-mono text-slate-400">LOW</span>. Escalation targets are ROLE or
                RESOURCE nodes that are HIGH or CRITICAL; POLICY nodes are never endpoints.
              </p>
            </div>
            <div>
              <div className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-slate-500">Edge types</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {EDGE_TYPE_ORDER.map((type) => (
                  <span
                    key={type}
                    className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] text-slate-300"
                    title={EDGE_TYPE_LABEL[type]}
                  >
                    {type}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-slate-500">
                Ids are trimmed, max 160 chars, and cannot contain whitespace. Edge types are case-insensitive in
                uploads. Duplicate edges are skipped with a warning.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
