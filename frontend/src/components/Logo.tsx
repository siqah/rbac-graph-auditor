import { cn } from '../lib/utils';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={cn('h-7 w-7 shrink-0', className)}
      aria-hidden="true"
    >
      <rect x="0.5" y="0.5" width="31" height="31" rx="7" fill="#0F131A" stroke="#2F3A4D" />
      <path
        d="M9.2 10.4 16 16l-1.4 7.4M16 16l7.2 5.2M16 16l6.6-6.2"
        stroke="#475569"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <circle cx="9" cy="10.2" r="2.5" fill="#7AA2D6" />
      <circle cx="23" cy="9.6" r="2.5" fill="#9B8FD6" />
      <circle cx="16" cy="16" r="2.8" fill="#2EB8D0" />
      <circle cx="15" cy="24.6" r="2.5" fill="#EF4444" />
      <circle cx="23.6" cy="21.6" r="2.2" fill="#8FA3BA" />
    </svg>
  );
}

export function Logo({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      {!compact ? (
        <span className="flex flex-col leading-none">
          <span className="text-[13.5px] font-semibold tracking-[-0.02em] text-ink-950">
            RBAC Graph Auditor
          </span>
          <span className="mt-1 hidden font-mono text-[8px] uppercase tracking-[0.18em] text-ink-400 sm:block">
            Precision security workbench
          </span>
        </span>
      ) : null}
    </span>
  );
}
