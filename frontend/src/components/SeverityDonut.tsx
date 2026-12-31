import { SEVERITY_META } from '../lib/presentation';
import type { Severity } from '../lib/types';

interface SeverityDonutProps {
  critical: number;
  high: number;
  medium: number;
  size?: number;
  label?: string;
}

const RADIUS = 54;
const STROKE = 12;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const VIEW = 140;
const CENTER = VIEW / 2;

export function SeverityDonut({
  critical,
  high,
  medium,
  size = 148,
  label = 'findings',
}: SeverityDonutProps) {
  const segments: Array<{ severity: Severity; value: number }> = [
    { severity: 'CRITICAL', value: critical },
    { severity: 'HIGH', value: high },
    { severity: 'MEDIUM', value: medium },
  ];
  const total = critical + high + medium;
  let offset = 0;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        className="h-full w-full -rotate-90"
        role="img"
        aria-label={`${total} ${label}: ${critical} critical, ${high} high, ${medium} medium`}
      >
        <circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          className="stroke-mist"
          strokeWidth={STROKE}
        />
        {total > 0
          ? segments.map(({ severity, value }) => {
              if (value <= 0) return null;
              const fraction = value / total;
              const length = fraction * CIRCUMFERENCE;
              const gap =
                total > 0 && value > 0 && segments.filter((s) => s.value > 0).length > 1 ? 2 : 0;
              const dash = Math.max(1, length - gap);
              const dashOffset = -offset;
              offset += length;
              return (
                <circle
                  key={severity}
                  cx={CENTER}
                  cy={CENTER}
                  r={RADIUS}
                  fill="none"
                  stroke={SEVERITY_META[severity].color}
                  strokeWidth={STROKE}
                  strokeDasharray={`${dash} ${CIRCUMFERENCE - dash}`}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="butt"
                  className="transition-all duration-500"
                />
              );
            })
          : null}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[32px] font-semibold leading-none tracking-[-0.03em] text-ink-950">
          {total}
        </span>
        <span className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.18em] text-ink-400">
          {label}
        </span>
      </div>
    </div>
  );
}

export function SeverityLegendRow({
  severity,
  count,
  total,
}: {
  severity: Severity;
  count: number;
  total: number;
}) {
  const meta = SEVERITY_META[severity];
  const percent = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <div className="flex items-center gap-3">
      <span
        className="h-2 w-2 shrink-0 rounded-[1px]"
        style={{ backgroundColor: meta.color }}
        aria-hidden="true"
      />
      <span className="w-16 shrink-0 text-[12.5px] text-ink-700">{meta.label}</span>
      <div className="h-1 min-w-0 flex-1 overflow-hidden bg-mist">
        <div
          className="h-full transition-all duration-500"
          style={{ width: `${percent}%`, backgroundColor: meta.color }}
        />
      </div>
      <span className="w-8 shrink-0 text-right font-mono text-[12px] font-medium text-ink-900">
        {count}
      </span>
      <span className="w-9 shrink-0 text-right font-mono text-[10.5px] text-ink-400">{percent}%</span>
    </div>
  );
}
