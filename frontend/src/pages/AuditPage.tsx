import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
} from '../components/ui';
import { api } from '../lib/api';
import { useShell } from '../lib/shell';
import type { AuditLogEntry } from '../lib/types';
import {
  cn,
  errorMessage,
  formatDateShort,
  pluralize,
  timeAgo,
} from '../lib/utils';

const LIMIT_OPTIONS = [25, 50, 100, 200] as const;

const ACTION_META: Record<string, { label: string; accent?: boolean }> = {
  'workspace.created': { label: 'Workspace created' },
  'snapshot.ingested': { label: 'Snapshot ingested' },
  'snapshot.demo_loaded': { label: 'Demo snapshots loaded' },
  'connector.created': { label: 'Connector registered' },
  'connector.synced': { label: 'Connector synced' },
  'connector.sync_failed': { label: 'Connector sync failed', accent: true },
  'connector.deleted': { label: 'Connector deleted' },
  'drift.critical_findings': { label: 'Critical drift detected', accent: true },
  'member.added': { label: 'Member added' },
  'member.role_changed': { label: 'Member role changed' },
  'member.removed': { label: 'Member removed' },
  'evidence.exported': { label: 'Evidence exported' },
};

function actionLabel(action: string): string {
  const known = ACTION_META[action];
  if (known) return known.label;
  return action
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ') || action;
}

function actionIsAccent(action: string): boolean {
  return ACTION_META[action]?.accent === true;
}

function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

interface MetadataItem {
  key: string;
  value: string;
}

function metadataValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (Array.isArray(value)) {
    if (value.length === 0) return 'none';
    if (
      value.every(
        (item) =>
          typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean',
      )
    ) {
      const joined = value.map(String).join(', ');
      return joined.length > 72 ? `${joined.slice(0, 72)}… (${value.length} items)` : joined;
    }
    return pluralize(value.length, 'item');
  }
  if (typeof value === 'object') {
    const serialized = JSON.stringify(value);
    return serialized.length > 72 ? `${serialized.slice(0, 72)}…` : serialized;
  }
  const text = String(value);
  return text.length > 96 ? `${text.slice(0, 96)}…` : text;
}

function metadataItems(metadata: Record<string, unknown> | null | undefined): MetadataItem[] {
  if (!metadata) return [];
  return Object.entries(metadata).map(([key, value]) => ({ key, value: metadataValue(value) }));
}

function AuditRow({ entry }: { entry: AuditLogEntry }) {
  const items = metadataItems(entry.metadata);
  const hasMetadata = Object.keys(entry.metadata ?? {}).length > 0;
  return (
    <div className="grid gap-2 px-4 py-4 md:grid-cols-[136px_172px_minmax(110px,0.6fr)_minmax(0,2fr)] md:items-start md:gap-4 sm:px-5">
      {/* Time */}
      <div className="min-w-0">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-400 md:hidden">
          Time
        </div>
        <div
          className="mt-0.5 text-[12px] font-medium leading-snug text-ink-900 md:mt-0"
          title={entry.createdAt}
        >
          {formatDateShort(entry.createdAt)}
        </div>
        <div className="mt-0.5 font-mono text-[10px] text-ink-400">
          {formatClock(entry.createdAt)} · {timeAgo(entry.createdAt)}
        </div>
      </div>

      {/* Action */}
      <div className="min-w-0">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-400 md:hidden">
          Action
        </div>
        <span
          className={cn(
            'mt-0.5 inline-flex max-w-full items-center rounded-sm border px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase leading-snug tracking-[0.06em] md:mt-0',
            actionIsAccent(entry.action)
              ? 'border-accent-600/60 bg-accent-50 text-accent-800'
              : 'border-line-strong bg-canvas text-ink-800',
          )}
        >
          {actionLabel(entry.action)}
        </span>
        <div className="mt-1 break-all font-mono text-[10px] text-ink-400">{entry.action}</div>
        <div className="mt-0.5 break-all font-mono text-[10px] text-ink-400">
          {entry.entityType}
          {entry.entityId ? ` · ${entry.entityId.slice(0, 8)}` : ''}
        </div>
      </div>

      {/* Actor */}
      <div className="min-w-0">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-400 md:hidden">
          Actor
        </div>
        <div
          className="mt-0.5 truncate text-[12px] font-medium text-ink-900 md:mt-0"
          title={entry.actorLabel}
        >
          {entry.actorLabel}
        </div>
        {entry.actorUserId ? (
          <div
            className="mt-0.5 truncate font-mono text-[10px] text-ink-400"
            title={entry.actorUserId}
          >
            {entry.actorUserId.slice(0, 8)}
          </div>
        ) : (
          <div className="mt-0.5 font-mono text-[10px] text-ink-400">automated actor</div>
        )}
      </div>

      {/* Summary + metadata */}
      <div className="min-w-0">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-400 md:hidden">
          Summary
        </div>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-800 md:mt-0">{entry.summary}</p>
        {hasMetadata ? (
          <>
            {items.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {items.map((item) => (
                  <span
                    key={item.key}
                    className="inline-flex max-w-full items-baseline gap-1 rounded-sm border border-line bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-ink-500"
                  >
                    <span className="text-ink-400">{item.key}</span>
                    <span className="break-all text-ink-800">{item.value}</span>
                  </span>
                ))}
              </div>
            ) : null}
            <details className="mt-2">
              <summary className="inline-flex cursor-pointer items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-ink-400 transition-colors hover:text-ink-800">
                Full JSON metadata
              </summary>
              <pre className="code-block mt-1.5 max-h-64 overflow-auto rounded border border-line bg-canvas p-3 text-[11px] leading-relaxed text-ink-700">
                {JSON.stringify(entry.metadata, null, 2)}
              </pre>
            </details>
          </>
        ) : (
          <div className="mt-1.5 font-mono text-[10px] text-ink-400">No metadata recorded</div>
        )}
      </div>
    </div>
  );
}

export function AuditPage() {
  const { workspace } = useShell();
  const [limit, setLimit] = useState<number>(50);

  const auditQuery = useQuery({
    queryKey: ['audit', workspace.id, limit],
    queryFn: () => api.listAuditLogs(workspace.id, limit),
  });

  const entries = auditQuery.data ?? [];
  const refreshing = auditQuery.isFetching;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`Audit log · ${workspace.name}`}
        title="Audit log"
        description="Newest-first ledger of workspace activity: snapshot ingests, connector syncs, drift escalations, member changes and evidence exports. Every workspace member can review the trail."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="audit-limit"
              className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-400"
            >
              Show
            </label>
            <select
              id="audit-limit"
              aria-label="Audit log entries to show"
              value={limit}
              onChange={(event) => setLimit(Number(event.target.value))}
              className="h-8 cursor-pointer rounded border border-line-strong bg-raised px-2 pr-7 font-mono text-[11px] text-ink-900 outline-none transition-colors focus:border-accent-600 focus:ring-2 focus:ring-accent-600/15"
            >
              {LIMIT_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option} events
                </option>
              ))}
            </select>
            <Button
              variant="secondary"
              size="sm"
              loading={refreshing}
              onClick={() => void auditQuery.refetch()}
            >
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </Button>
          </div>
        }
      />

      {auditQuery.isLoading ? (
        <LoadingBlock label="Loading audit trail…" />
      ) : auditQuery.isError ? (
        <ErrorBlock
          title="Could not load the audit log"
          message={errorMessage(auditQuery.error)}
          onRetry={() => void auditQuery.refetch()}
        />
      ) : entries.length === 0 ? (
        <EmptyState
          title="No audit events yet"
          description="Workspace activity — snapshot ingests, connector syncs, drift escalations, member changes and evidence exports — will appear here in newest-first order."
        />
      ) : (
        <section className="panel overflow-hidden" aria-label="Audit log entries">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-canvas/50 px-4 py-3 sm:px-5">
            <div className="text-[12px] text-ink-500">
              <span className="font-medium text-ink-900">{pluralize(entries.length, 'event')}</span>{' '}
              shown, newest first
            </div>
            <span className="font-mono text-[10px] text-ink-400">
              append-only ledger · limit {limit}
            </span>
          </div>

          <div className="hidden gap-4 border-b border-line px-4 pb-2 pt-3 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-400 md:grid md:grid-cols-[136px_172px_minmax(110px,0.6fr)_minmax(0,2fr)] sm:px-5">
            <span>Time</span>
            <span>Action</span>
            <span>Actor</span>
            <span>Summary & metadata</span>
          </div>

          <div className="divide-y divide-line">
            {entries.map((entry) => (
              <AuditRow key={entry.id} entry={entry} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
