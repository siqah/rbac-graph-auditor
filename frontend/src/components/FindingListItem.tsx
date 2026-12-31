import type { ReactNode } from 'react';
import { FINDING_TYPE_META, SEVERITY_META } from '../lib/presentation';
import type { Finding } from '../lib/types';
import { cn, pluralize } from '../lib/utils';

export function findingSummaryLine(finding: Finding): string {
  switch (finding.findingType) {
    case 'ESCALATION_PATH': {
      const hops = finding.path.edges.length;
      return `${finding.sourceExternalId} → ${finding.targetExternalId ?? '—'} · ${pluralize(hops, 'hop')}`;
    }
    case 'CYCLE': {
      const members = finding.path.nodes.length;
      return `${pluralize(finding.path.edges.length, 'edge')} · ${pluralize(members, 'node')} in loop`;
    }
    case 'SHADOW_ADMIN': {
      const targets = Math.max(0, finding.path.nodes.length - 1);
      return `${pluralize(targets, 'critical resource')} reached`;
    }
    default:
      return '';
  }
}

export function findingCategoryLabel(finding: Finding): string {
  return FINDING_TYPE_META[finding.findingType]?.shortLabel ?? finding.findingType;
}

interface FindingListItemProps {
  finding: Finding;
  active?: boolean;
  onClick?: () => void;
  trailing?: ReactNode;
  showType?: boolean;
  density?: 'compact' | 'comfortable';
  className?: string;
}

export function FindingListItem({
  finding,
  active = false,
  onClick,
  trailing,
  showType = true,
  density = 'comfortable',
  className,
}: FindingListItemProps) {
  const severity = SEVERITY_META[finding.severity] ?? SEVERITY_META.MEDIUM;
  const typeMeta = FINDING_TYPE_META[finding.findingType];
  const summary = findingSummaryLine(finding);
  const railColor = severity.color;
  const railWidth = active || finding.severity === 'CRITICAL' ? 2 : 1;

  const body = (
    <>
      <span
        className="absolute inset-y-0 left-0"
        style={{ backgroundColor: railColor, width: railWidth }}
        aria-hidden="true"
      />
      <div className="flex items-baseline gap-2">
        <span
          className={cn(
            'font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em]',
            severity.textClass,
          )}
        >
          {severity.label}
        </span>
        {showType ? (
          <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-400">
            {typeMeta?.shortLabel ?? finding.findingType}
          </span>
        ) : null}
        <span className="ml-auto shrink-0 font-mono text-[10px] text-ink-400">
          {finding.findingType === 'ESCALATION_PATH'
            ? pluralize(finding.path.edges.length, 'hop')
            : finding.findingType === 'CYCLE'
              ? `${finding.path.edges.length} edges`
              : `${Math.max(0, finding.path.nodes.length - 1)} critical`}
        </span>
      </div>
      <div className="mt-1 line-clamp-2 text-[13px] font-medium leading-snug tracking-[-0.005em] text-ink-950">
        {finding.title}
      </div>
      <div className="mt-1 truncate font-mono text-[10px] leading-relaxed text-ink-400">{summary}</div>
    </>
  );

  const shared = cn(
    'group relative w-full border-b border-line pl-4 pr-3 text-left transition-colors duration-150 last:border-b-0',
    density === 'compact' ? 'py-2.5' : 'py-3',
    active
      ? 'border-line-strong bg-mist/80'
      : onClick
        ? 'hover:bg-mist/50'
        : 'bg-transparent',
    className,
  );

  if (!onClick) {
    return (
      <div className={shared}>
        {body}
        {trailing ? <div className="mt-2">{trailing}</div> : null}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        shared,
        'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500',
      )}
      aria-pressed={active}
    >
      {body}
      {trailing ? <div className="mt-2">{trailing}</div> : null}
    </button>
  );
}
