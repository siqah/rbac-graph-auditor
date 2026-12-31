import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  Notice,
  PageHeader,
  SourceBadge,
  TextInput,
  buttonClass,
} from '../components/ui';
import { api } from '../lib/api';
import {
  CONNECTOR_TYPE_META,
  CONNECTOR_TYPE_ORDER,
  buildConnectorConfig,
  connectorSummaryText,
  createEmptyConnectorForm,
  validateConnectorForm,
  type ConnectorFormErrors,
  type ConnectorFormField,
  type ConnectorFormValues,
} from '../lib/connectors';
import { canWrite } from '../lib/permissions';
import { useShell } from '../lib/shell';
import type {
  Connector,
  ConnectorSyncResponse,
  ConnectorType,
  CreateConnectorInput,
} from '../lib/types';
import { cn, errorMessage, formatDate, pluralize, timeAgo } from '../lib/utils';

const EMPTY_CONNECTORS: Connector[] = [];

const FIELD_INPUT_IDS: Record<ConnectorFormField, string> = {
  name: 'connector-name',
  region: 'connector-region',
  accessKeyId: 'connector-access-key-id',
  secretAccessKey: 'connector-secret-access-key',
  sessionToken: 'connector-session-token',
  organization: 'connector-organization',
  token: 'connector-token',
  baseUrl: 'connector-base-url',
};

function ConnectorField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  type = 'text',
  placeholder,
  autoComplete = 'off',
  maxLength,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  type?: 'text' | 'password';
  placeholder?: string;
  autoComplete?: string;
  maxLength?: number;
}) {
  const descriptionId = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[12.5px] font-medium text-ink-800">
        {label}
      </label>
      <TextInput
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        spellCheck={false}
        maxLength={maxLength}
        aria-invalid={error ? true : undefined}
        aria-describedby={descriptionId}
        className={error ? 'border-critical focus:border-critical focus:ring-critical/20' : undefined}
      />
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-[11.5px] leading-relaxed text-critical">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-[11.5px] leading-relaxed text-ink-400">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function ConnectorsPage() {
  const { workspace, selectSnapshot } = useShell();
  const queryClient = useQueryClient();
  const syncBannerRef = useRef<HTMLElement | null>(null);
  const canWriteWorkspace = canWrite(workspace.role);

  const [form, setForm] = useState<ConnectorFormValues>(() => createEmptyConnectorForm());
  const [errors, setErrors] = useState<ConnectorFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [createdName, setCreatedName] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<ConnectorSyncResponse | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{ title: string; message: string } | null>(null);

  useEffect(() => {
    setLastSync(null);
    setActionError(null);
    setConfirmDeleteId(null);
    setCreatedName(null);
    setFormError(null);
  }, [workspace.id]);

  const connectorsQuery = useQuery({
    queryKey: ['connectors', workspace.id],
    queryFn: () => api.listConnectors(workspace.id),
  });
  const connectors = connectorsQuery.data ?? EMPTY_CONNECTORS;

  const createMutation = useMutation({
    mutationFn: (input: CreateConnectorInput) => api.createConnector(input),
    onMutate: () => {
      setFormError(null);
      setCreatedName(null);
    },
    onSuccess: async (connector, variables) => {
      setCreatedName(connector.name);
      setForm(createEmptyConnectorForm(variables.type));
      setErrors({});
      await queryClient.invalidateQueries({ queryKey: ['connectors', workspace.id] });
    },
    onError: (error) => {
      setFormError(errorMessage(error));
    },
  });

  const syncMutation = useMutation({
    mutationFn: (connector: Connector) => api.syncConnector(connector.id),
    onMutate: () => {
      setActionError(null);
      setConfirmDeleteId(null);
    },
    onSuccess: async (response) => {
      setLastSync(response);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['connectors', workspace.id] }),
        queryClient.invalidateQueries({ queryKey: ['snapshots', workspace.id] }),
      ]);
      selectSnapshot(response.snapshot.id);
      window.setTimeout(() => syncBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    },
    onError: (error, connector) => {
      setActionError({
        title: `Sync failed for ${connector.name}`,
        message: errorMessage(error),
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (connector: Connector) => api.deleteConnector(connector.id),
    onMutate: () => {
      setActionError(null);
    },
    onSuccess: async (_result, connector) => {
      setConfirmDeleteId(null);
      setLastSync((current) => (current?.connector.id === connector.id ? null : current));
      await queryClient.invalidateQueries({ queryKey: ['connectors', workspace.id] });
    },
    onError: (error, connector) => {
      setConfirmDeleteId(null);
      setActionError({
        title: `Delete failed for ${connector.name}`,
        message: errorMessage(error),
      });
    },
  });

  const updateField = (field: ConnectorFormField, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  };

  const handleTypeChange = (type: ConnectorType) => {
    setForm((current) => ({ ...current, type }));
    setErrors({});
    setFormError(null);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = validateConnectorForm(form);
    setErrors(nextErrors);
    setFormError(null);
    const firstError = Object.keys(nextErrors)[0] as ConnectorFormField | undefined;
    if (firstError) {
      document.getElementById(FIELD_INPUT_IDS[firstError])?.focus();
      return;
    }
    setCreatedName(null);
    createMutation.mutate({
      workspaceId: workspace.id,
      name: form.name.trim(),
      type: form.type,
      config: buildConnectorConfig(form),
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`Connectors · ${workspace.name}`}
        title="Connectors"
        description="Register AWS IAM or GitHub organization credentials and sync provider access data into snapshots. Manual syncs and scheduled background pulls run through the same validation, drift detection and analysis pipeline as uploaded exports."
        actions={
          <Link to="/app/snapshots" className={buttonClass('secondary', 'sm')}>
            Snapshots
          </Link>
        }
      />

      {/* Sync result banner */}
      {lastSync ? (
        <section
          ref={syncBannerRef}
          className="panel scroll-mt-24 border-l-2 border-l-ink-950 p-4 sm:p-5"
          role="status"
        >
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <h2 className="text-[14.5px] font-semibold tracking-[-0.015em] text-ink-950">
                    Connector “{lastSync.connector.name}” synced as snapshot “{lastSync.snapshot.label}”
                  </h2>
                  <SourceBadge source={lastSync.snapshot.source} />
                </div>
                <button
                  type="button"
                  onClick={() => setLastSync(null)}
                  className="rounded-sm px-1.5 py-0.5 font-mono text-[11px] text-ink-400 transition-colors hover:bg-mist hover:text-ink-800"
                  aria-label="Dismiss sync summary"
                >
                  ×
                </button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded border border-line bg-line sm:grid-cols-6">
                {[
                  { label: 'nodes', value: lastSync.summary.totalNodes },
                  { label: 'edges', value: lastSync.summary.totalEdges },
                  { label: 'critical escalation paths', value: lastSync.summary.criticalEscalationPaths },
                  { label: 'high escalation paths', value: lastSync.summary.highEscalationPaths },
                  { label: 'cycles', value: lastSync.summary.cycles },
                  { label: 'shadow admins', value: lastSync.summary.shadowAdmins },
                ].map((item) => (
                  <div key={item.label} className="min-w-0 bg-paper px-2.5 py-2">
                    <div className="font-mono text-[15px] font-semibold leading-none text-ink-950">
                      {item.value}
                    </div>
                    <div className="mt-1.5 text-[10.5px] leading-tight text-ink-400">{item.label}</div>
                  </div>
                ))}
              </div>
              {lastSync.warnings.length > 0 ? (
                <div className="mt-3 rounded border border-line border-l-2 border-l-ink-600 bg-canvas p-3">
                  <div className="text-[12px] font-medium text-ink-900">
                    {pluralize(lastSync.warnings.length, 'sync warning')}
                  </div>
                  <ul className="mt-1.5 list-inside list-disc space-y-1 text-[12px] leading-relaxed text-ink-600">
                    {lastSync.warnings.slice(0, 8).map((warning, index) => (
                      <li key={index}>{warning}</li>
                    ))}
                  </ul>
                  {lastSync.warnings.length > 8 ? (
                    <div className="mt-1.5 text-[11.5px] text-ink-500">
                      …and {lastSync.warnings.length - 8} more warnings.
                    </div>
                  ) : null}
                </div>
              ) : null}
              {lastSync.drift ? (
                <div className="mt-3 rounded border border-line bg-canvas/60 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-400">
                        Drift against previous connector snapshot
                      </div>
                      <p className="mt-1 text-[12px] leading-relaxed text-ink-600">
                        {lastSync.drift.newFindingCount > 0
                          ? `${pluralize(lastSync.drift.newFindingCount, 'new finding')} appeared`
                          : 'No new findings appeared'}
                        {lastSync.drift.resolvedFindingCount > 0
                          ? ` and ${pluralize(lastSync.drift.resolvedFindingCount, 'finding')} resolved`
                          : ''}
                        .{' '}
                        {lastSync.drift.newCriticalFindingCount > 0
                          ? `${pluralize(lastSync.drift.newCriticalFindingCount, 'new critical finding')} logged to the audit trail.`
                          : 'No new critical findings.'}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <Link to="/app/drift" className={buttonClass('secondary', 'sm')}>
                        Compare drift
                      </Link>
                      <Link to="/app/evidence" className={buttonClass('secondary', 'sm')}>
                        Evidence pack
                      </Link>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded border border-line bg-line sm:grid-cols-3 lg:grid-cols-5">
                    {[
                      {
                        label: 'New findings',
                        value: `+${lastSync.drift.newFindingCount}`,
                        sub: `${lastSync.drift.newEscalationPathCount} paths · ${lastSync.drift.newCycleCount} cycles`,
                      },
                      {
                        label: 'New critical findings',
                        value: `+${lastSync.drift.newCriticalFindingCount}`,
                        sub: `${lastSync.drift.resolvedCriticalFindingCount} critical resolved`,
                      },
                      {
                        label: 'Resolved findings',
                        value:
                          lastSync.drift.resolvedFindingCount > 0
                            ? `−${lastSync.drift.resolvedFindingCount}`
                            : '0',
                        sub: `${lastSync.drift.resolvedEscalationPathCount} paths · ${lastSync.drift.resolvedCycleCount} cycles`,
                      },
                      {
                        label: 'Edges added / removed',
                        value: `+${lastSync.drift.addedEdgeCount} / −${lastSync.drift.removedEdgeCount}`,
                        sub: `${lastSync.drift.addedNodeCount} added · ${lastSync.drift.removedNodeCount} removed nodes`,
                      },
                      {
                        label: 'New critical escalation paths',
                        value: `+${lastSync.drift.newCriticalEscalationPathCount}`,
                        sub: `${lastSync.drift.newHighEscalationPathCount} high · ${lastSync.drift.newShadowAdminCount} shadow admins`,
                      },
                    ].map((item) => (
                      <div key={item.label} className="min-w-0 bg-paper px-2.5 py-2">
                        <div className="font-mono text-[14px] font-semibold leading-none text-ink-950">
                          {item.value}
                        </div>
                        <div className="mt-1.5 text-[10px] leading-tight text-ink-600">
                          {item.label}
                        </div>
                        <div className="mt-0.5 font-mono text-[9.5px] leading-tight text-ink-400">
                          {item.sub}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="mt-3 rounded border border-dashed border-line px-3.5 py-2.5 text-[12px] leading-relaxed text-ink-500">
                  First sync — no previous snapshot from this connector to compare. Future syncs report
                  drift here and log new critical findings to the audit trail.
                </div>
              )}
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
                {!lastSync.drift ? (
                  <Link to="/app/evidence" className={buttonClass('secondary', 'sm')}>
                    Evidence pack
                  </Link>
                ) : null}
                <span className="font-mono text-[10.5px] text-ink-400">Now set as the active snapshot.</span>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {!canWriteWorkspace ? (
        <Notice tone="info" title="Read-only access">
          Connector registration, manual syncs and deletion require owner or editor access. You can review every
          registered connector, its last sync time and its latest synced snapshot. Scheduled pulls and drift
          detection continue in the background.
        </Notice>
      ) : null}

      <div className="grid items-start gap-5 lg:grid-cols-12">
        {/* Register connector */}
        {canWriteWorkspace ? (
        <section className="panel p-5 sm:p-6 lg:col-span-5">
          <div className="border-b border-line pb-4">
            <div className="eyebrow">Register source</div>
            <h2 className="mt-1.5 text-[17px] font-semibold tracking-[-0.02em] text-ink-950">
              Connect a provider
            </h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-500">
              Use read-only credentials scoped to the account or organization you want to audit. Credentials are
              encrypted at rest with AES-256-GCM and never returned by the API.
            </p>
          </div>

          {createdName ? (
            <Notice
              tone="success"
              className="mt-4"
              title={`Connector “${createdName}” saved`}
              action={
                <button
                  type="button"
                  onClick={() => setCreatedName(null)}
                  className="rounded-sm px-1.5 py-0.5 font-mono text-[11px] text-ink-400 transition-colors hover:bg-mist hover:text-ink-800"
                  aria-label="Dismiss connector notice"
                >
                  ×
                </button>
              }
            >
              Credentials are encrypted at rest. Run Sync now to pull its first snapshot and analyze it.
            </Notice>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <fieldset>
              <legend className="mb-1.5 text-[12.5px] font-medium text-ink-800">Provider</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {CONNECTOR_TYPE_ORDER.map((type) => {
                  const meta = CONNECTOR_TYPE_META[type];
                  const selected = form.type === type;
                  return (
                    <label key={type} className="cursor-pointer">
                      <input
                        type="radio"
                        name="connector-type"
                        value={type}
                        checked={selected}
                        onChange={() => handleTypeChange(type)}
                        className="peer sr-only"
                      />
                      <span className="flex h-full flex-col rounded border border-line bg-paper px-3 py-2.5 transition-colors peer-checked:border-ink-950 peer-checked:bg-raised peer-focus-visible:ring-2 peer-focus-visible:ring-accent-500 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-paper">
                        <span className="flex items-center gap-2 text-[13px] font-medium text-ink-950">
                          <span
                            className={cn(
                              'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border',
                              selected ? 'border-accent-600' : 'border-ink-300',
                            )}
                            aria-hidden="true"
                          >
                            {selected ? <span className="h-1.5 w-1.5 rounded-full bg-accent-600" /> : null}
                          </span>
                          {meta.label}
                        </span>
                        <span className="mt-1 pl-[22px] text-[11.5px] leading-relaxed text-ink-400">
                          {meta.description}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <ConnectorField
              id="connector-name"
              label="Connector name"
              value={form.name}
              onChange={(value) => updateField('name', value)}
              error={errors.name}
              placeholder={form.type === 'AWS_IAM' ? 'Production AWS' : 'GitHub organization'}
              hint="Shown on synced snapshots and in the active snapshot selector."
            />

            {form.type === 'AWS_IAM' ? (
              <div key="aws-fields" className="space-y-4">
                <ConnectorField
                  id="connector-region"
                  label="AWS region"
                  value={form.region}
                  onChange={(value) => updateField('region', value)}
                  error={errors.region}
                  placeholder="us-east-1"
                />
                <ConnectorField
                  id="connector-access-key-id"
                  label="Access key ID"
                  value={form.accessKeyId}
                  onChange={(value) => updateField('accessKeyId', value)}
                  error={errors.accessKeyId}
                  placeholder="AKIA…"
                  maxLength={128}
                  hint="Use an IAM user with read-only permissions for IAM users, groups, roles and policies."
                />
                <ConnectorField
                  id="connector-secret-access-key"
                  label="Secret access key"
                  type="password"
                  value={form.secretAccessKey}
                  onChange={(value) => updateField('secretAccessKey', value)}
                  error={errors.secretAccessKey}
                  placeholder="Secret access key"
                  autoComplete="new-password"
                  maxLength={256}
                  hint="Encrypted at rest and never returned by the API."
                />
                <ConnectorField
                  id="connector-session-token"
                  label="Session token (optional)"
                  type="password"
                  value={form.sessionToken}
                  onChange={(value) => updateField('sessionToken', value)}
                  error={errors.sessionToken}
                  placeholder="Only for temporary STS credentials"
                  autoComplete="off"
                  maxLength={2048}
                />
              </div>
            ) : (
              <div key="github-fields" className="space-y-4">
                <ConnectorField
                  id="connector-organization"
                  label="Organization login"
                  value={form.organization}
                  onChange={(value) => updateField('organization', value)}
                  error={errors.organization}
                  placeholder="acme"
                  maxLength={39}
                />
                <ConnectorField
                  id="connector-token"
                  label="Access token"
                  type="password"
                  value={form.token}
                  onChange={(value) => updateField('token', value)}
                  error={errors.token}
                  placeholder="ghp_… or github_pat_…"
                  autoComplete="new-password"
                  maxLength={512}
                  hint="Encrypted at rest and never returned by the API. Needs read access to organization members, teams and repositories."
                />
                <ConnectorField
                  id="connector-base-url"
                  label="API base URL (optional)"
                  value={form.baseUrl}
                  onChange={(value) => updateField('baseUrl', value)}
                  error={errors.baseUrl}
                  placeholder="https://api.github.com"
                  maxLength={300}
                  hint="Set only for GitHub Enterprise Server, for example https://ghe.example.com/api/v3."
                />
              </div>
            )}

            {formError ? (
              <Notice tone="error" title="Could not save connector">
                {formError}
              </Notice>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button type="submit" size="lg" loading={createMutation.isPending}>
                {createMutation.isPending ? 'Saving connector…' : 'Save connector'}
              </Button>
              <span className="text-[11.5px] leading-relaxed text-ink-400">
                Syncs run on demand and on the background schedule. Saved secrets stay write-only.
              </span>
            </div>
          </form>
        </section>
        ) : null}

        {/* Connector list */}
        <section
          className={cn('panel p-5 sm:p-6', canWriteWorkspace ? 'lg:col-span-7' : 'lg:col-span-12')}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink-950">
                Registered connectors
              </h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-ink-500">
                {canWriteWorkspace
                  ? 'Sync a connector to fetch a fresh snapshot. Scheduled pulls run automatically; earlier snapshots are kept and remain available for drift and evidence review.'
                  : 'Scheduled pulls refresh connectors automatically. Earlier snapshots are kept and remain available for drift and evidence review.'}
              </p>
            </div>
            <span className="rounded-sm border border-line bg-canvas px-2.5 py-1 font-mono text-[10.5px] text-ink-700">
              {pluralize(connectors.length, 'connector')}
            </span>
          </div>

          {actionError ? (
            <Notice
              tone="error"
              className="mt-4"
              title={actionError.title}
              action={
                <button
                  type="button"
                  onClick={() => setActionError(null)}
                  className="rounded-sm px-1.5 py-0.5 font-mono text-[11px] text-ink-400 transition-colors hover:bg-mist hover:text-ink-800"
                  aria-label="Dismiss connector error"
                >
                  ×
                </button>
              }
            >
              {actionError.message}
            </Notice>
          ) : null}

          {connectorsQuery.isLoading ? (
            <LoadingBlock label="Loading connectors…" className="mt-5" />
          ) : connectorsQuery.isError ? (
            <ErrorBlock
              className="mt-5"
              title="Could not load connectors"
              message={errorMessage(connectorsQuery.error)}
              onRetry={() => void connectorsQuery.refetch()}
            />
          ) : connectors.length === 0 ? (
            <EmptyState
              title="No connectors registered yet"
              description={
                canWriteWorkspace
                  ? 'Register an AWS IAM or GitHub organization connector on the left to sync fresh access snapshots into this workspace. Uploaded snapshots stay available on the Snapshots page.'
                  : 'No connectors are registered in this workspace yet. An owner or editor can register an AWS IAM or GitHub organization connector to sync fresh access snapshots automatically.'
              }
              className="mt-5 border-0 bg-transparent py-8"
            />
          ) : (
            <div className="mt-5 space-y-1.5">
              {connectors.map((connector) => {
                const meta = CONNECTOR_TYPE_META[connector.type];
                const syncing = syncMutation.isPending && syncMutation.variables?.id === connector.id;
                const deleting = deleteMutation.isPending && deleteMutation.variables?.id === connector.id;
                const busy = syncMutation.isPending || deleteMutation.isPending;
                const confirming = confirmDeleteId === connector.id;
                return (
                  <div
                    key={connector.id}
                    className="rounded border border-line bg-paper px-3.5 py-3 transition-colors hover:border-line-strong"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-[13.5px] font-medium text-ink-950">{connector.name}</h3>
                          <SourceBadge source={meta.source} />
                          <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-ink-400">
                            {meta.label}
                          </span>
                        </div>
                        <div className="mt-1 text-[12px] leading-relaxed text-ink-600">
                          {connectorSummaryText(connector)}
                        </div>
                        <div
                          className="mt-1 font-mono text-[10.5px] text-ink-400"
                          title={connector.lastSyncedAt ? formatDate(connector.lastSyncedAt) : undefined}
                        >
                          {connector.lastSyncedAt
                            ? `Last synced ${timeAgo(connector.lastSyncedAt)}`
                            : 'Never synced'}
                          {connector.lastSnapshotId
                            ? ` · snapshot ${connector.lastSnapshotId.slice(0, 8)}`
                            : ''}
                        </div>
                      </div>
                      {canWriteWorkspace ? (
                        <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:justify-end">
                          {confirming ? (
                            <>
                              <Button
                                variant="danger"
                                size="sm"
                                loading={deleting}
                                disabled={deleteMutation.isPending}
                                onClick={() => deleteMutation.mutate(connector)}
                                aria-label={`Confirm delete ${connector.name}`}
                              >
                                Confirm delete
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={deleteMutation.isPending}
                                onClick={() => setConfirmDeleteId(null)}
                                aria-label={`Cancel deleting ${connector.name}`}
                              >
                                Cancel
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                variant="secondary"
                                size="sm"
                                loading={syncing}
                                disabled={busy}
                                onClick={() => syncMutation.mutate(connector)}
                              >
                                {syncing ? 'Syncing…' : 'Sync now'}
                              </Button>
                              <Button
                                variant="danger"
                                size="sm"
                                disabled={busy}
                                onClick={() => {
                                  setActionError(null);
                                  setConfirmDeleteId(connector.id);
                                }}
                                aria-label={`Delete ${connector.name}`}
                              >
                                Delete
                              </Button>
                            </>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Provider mapping reference */}
      <section className="panel p-5 sm:p-6">
        <div className="eyebrow">Provider mapping</div>
        <h2 className="mt-1.5 text-[17px] font-semibold tracking-[-0.02em] text-ink-950">
          How provider access becomes graph edges
        </h2>
        <p className="mt-1 max-w-3xl text-[12.5px] leading-relaxed text-ink-500">
          Each manual or scheduled sync converts provider data into the same node and edge model used by uploads, so
          escalation paths, circular inheritance, shadow admins and drift work identically on connector snapshots.
        </p>
        <div className="mt-4 border-t border-line">
          <div className="hidden gap-4 border-b border-line py-2 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-400 md:grid md:grid-cols-[170px_minmax(0,1fr)_minmax(0,1.25fr)]">
            <span>Provider</span>
            <span>Reads</span>
            <span>Graph mapping</span>
          </div>
          <div className="grid gap-1.5 border-b border-line py-3 text-[12px] leading-relaxed md:grid-cols-[170px_minmax(0,1fr)_minmax(0,1.25fr)] md:gap-4">
            <div className="font-medium text-ink-950">AWS IAM</div>
            <div className="text-ink-500">
              Users, group memberships, roles, role trust relationships, and managed or inline policies.
            </div>
            <div className="text-ink-500">
              Identities and roles grant policies; policies grant resources as CAN_READ, CAN_WRITE or CAN_ADMIN.
              Wildcard admin statements map to CRITICAL. Unreadable managed policies fall back to name classification
              with a warning.
            </div>
          </div>
          <div className="grid gap-1.5 py-3 text-[12px] leading-relaxed md:grid-cols-[170px_minmax(0,1fr)_minmax(0,1.25fr)] md:gap-4">
            <div className="font-medium text-ink-950">GitHub organization</div>
            <div className="text-ink-500">
              Organization members, owners, teams, repositories, and each team’s repository permission levels.
            </div>
            <div className="text-ink-500">
              Members join teams; team and owner roles grant repositories as CAN_READ, CAN_WRITE or CAN_ADMIN.
              Private repositories are HIGH sensitivity, rising to CRITICAL when a team has admin access.
            </div>
          </div>
        </div>
        <p className="mt-3 text-[11.5px] leading-relaxed text-ink-400">
          Manual and scheduled connector syncs create ordinary snapshots and never modify or delete earlier snapshots.
          New critical findings are logged and recorded in the audit log. Deleting a connector removes its encrypted
          configuration but keeps the snapshots it already produced.
        </p>
      </section>
    </div>
  );
}
