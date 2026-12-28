import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { Finding } from '../lib/types';
import { pluralize } from '../lib/utils';
import { PathView } from './PathView';
import { Button, FindingTypeBadge, SeverityBadge } from './ui';

const PROOF_CAPTION: Record<Finding['findingType'], string> = {
  ESCALATION_PATH:
    'Shortest proof found by breadth-first search from the identity to the sensitive target.',
  CYCLE:
    'Cycle reconstructed from the strongly connected component found by Tarjan’s algorithm.',
  SHADOW_ADMIN:
    'Critical resources reached by depth-first search, plus the shortest-path tree that proves each one.',
};

interface FindingDetailProps {
  finding: Finding;
  onBack?: () => void;
  onNodeClick?: (externalId: string) => void;
  actions?: ReactNode;
  contextNote?: ReactNode;
  emphasizedEdges?: Set<string>;
  className?: string;
}

function MetaCell({
  label,
  value,
  sub,
  mono = false,
}: {
  label: string;
  value: ReactNode;
  sub?: string;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0 bg-paper px-3.5 py-3">
      <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-ink-400">{label}</div>
      <div
        className={`mt-1 truncate text-[12.5px] font-medium text-ink-950 ${
          mono ? 'font-mono text-[11px]' : ''
        }`}
      >
        {value}
      </div>
      {sub ? <div className="mt-0.5 truncate font-mono text-[10px] text-ink-400">{sub}</div> : null}
    </div>
  );
}

export function FindingDetail({
  finding,
  onBack,
  onNodeClick,
  actions,
  contextNote,
  emphasizedEdges,
  className,
}: FindingDetailProps) {
  const first = finding.path.nodes[0];
  const last = finding.path.nodes[finding.path.nodes.length - 1];
  const isEscalation = finding.findingType === 'ESCALATION_PATH';
  const isCycle = finding.findingType === 'CYCLE';
  const resourceCount = Math.max(0, finding.path.nodes.length - 1);
  const fingerprint = finding.key;
  const typeMeta = PROOF_CAPTION[finding.findingType] ? finding.findingType : 'ESCALATION_PATH';

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {onBack ? (
            <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={onBack} className="-ml-2">
              All findings
            </Button>
          ) : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <SeverityBadge severity={finding.severity} />
        <FindingTypeBadge type={finding.findingType} />
      </div>

      <h2 className="mt-3 text-[19px] font-semibold leading-snug tracking-[-0.02em] text-ink-950 sm:text-[22px]">
        {finding.title}
      </h2>
      <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-ink-600">{finding.description}</p>

      {contextNote ? <div className="mt-4">{contextNote}</div> : null}

      <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded border border-line bg-line">
        <MetaCell
          label="Source"
          value={first?.label ?? finding.sourceExternalId}
          sub={first?.externalId ?? finding.sourceExternalId}
        />
        {isEscalation ? (
          <MetaCell
            label="Target"
            value={last?.label ?? finding.targetExternalId ?? '—'}
            sub={last?.externalId ?? finding.targetExternalId ?? undefined}
          />
        ) : isCycle ? (
          <MetaCell
            label="Loop"
            value="Closed inheritance cycle"
            sub={pluralize(finding.path.nodes.length, 'member')}
          />
        ) : (
          <MetaCell
            label="Exposure"
            value={pluralize(resourceCount, 'critical resource')}
            sub="≥ 60% of critical resources"
          />
        )}
        <MetaCell
          label="Proof size"
          value={`${pluralize(finding.path.nodes.length, 'node')} · ${pluralize(finding.path.edges.length, 'edge')}`}
        />
        <MetaCell
          label="Fingerprint"
          value={fingerprint.split(':')[0]}
          sub={fingerprint.split(':')[1]?.slice(0, 24) + '…'}
          mono
        />
      </div>

      <div className="mt-6 flex items-baseline justify-between gap-3 border-b border-line pb-1.5">
        <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ink-700">
          Proof path
        </span>
        <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-ink-400">
          {pluralize(finding.path.edges.length, 'edge')}
        </span>
      </div>
      <p className="mb-3 mt-2 text-[12px] leading-relaxed text-ink-500">{PROOF_CAPTION[typeMeta]}</p>

      <PathView finding={finding} emphasizedEdges={emphasizedEdges} onNodeClick={onNodeClick} />
    </div>
  );
}
