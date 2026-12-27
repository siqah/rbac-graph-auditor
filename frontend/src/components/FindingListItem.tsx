import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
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
  const TypeIcon = typeMeta?.icon;
  const summary = findingSummaryLine(finding);

  const body = (
    <>
      <span
        className="absolute inset-y-2.5 left-0 w-[3px] rounded-r-full"
        style={{ backgroundColor: severity.color }}
        aria-hidden="true"
      />
      <div className="flex items-center gap-2">
        <span
          className="inline-flex items-center gap-1 font-mono text-[10px] font-medium uppercase tracking-wider"
          style={{ color: severity.color }}
        >
          {severity.label}
        </span>
        {showType ? (
          <>
            <span className="text-slate-700" aria-hidden="true">
              /
            </span>
            <span className="inline-flex items-center gap-1 text-[10.5px] text-slate-400">
              {TypeIcon ? <TypeIcon className="h-3 w-3" aria-hidden="true" /> : null}
              {typeMeta?.shortLabel ?? finding.findingType}
            </span>
          </>
        ) : null}
        <span className="ml-auto shrink-0 font-mono text-[10px] text-slate-500">
          {finding.findingType === 'ESCALATION_PATH'
            ? pluralize(finding.path.edges.length, 'hop')
            : finding.findingType === 'CYCLE'
              ? `${finding.path.edges.length} edges`
              : `${Math.max(0, finding.path.nodes.length - 1)} critical`}
        </span>
      </div>
      <div className="mt-1 line-clamp-2 text-[13px] font-medium leading-snug text-slate-100">
        {finding.title}
      </div>
      <div className="mt-1 truncate font-mono text-[10.5px] text-slate-500">{summary}</div>
    </>
  );

  const shared = cn(
    'group relative w-full overflow-hidden rounded-xl border pl-4 pr-3 text-left transition duration-150',
    density === 'compact' ? 'py-2' : 'py-2.5',
    active
      ? 'border-accent-400/40 bg-accent-400/[0.07] shadow-[0_0_0_1px_rgba(34,211,238,0.08)]'
      : 'border-white/[0.055] bg-white/[0.02] hover:border-white/[0.12] hover:bg-white/[0.045]',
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
    <button type="button" onClick={onClick} className={cn(shared, 'cursor-pointer')} aria-pressed={active}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {body}
          {trailing ? <div className="mt-2">{trailing}</div> : null}
        </div>
        <ChevronRight
          className={cn(
            'mt-1 h-4 w-4 shrink-0 transition',
            active ? 'text-accent-300' : 'text-slate-600 group-hover:translate-x-0.5 group-hover:text-slate-400',
          )}
          aria-hidden="true"
        />
      </div>
    </button>
  );
}
