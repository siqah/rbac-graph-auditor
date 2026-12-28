import { cn } from '../lib/utils';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={cn('h-7 w-7', className)}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="4" fill="#17150F" />
      <path
        d="M11 9.5h4.2l5.2 6.5M11 22.5h4.2l5.2-6.5"
        stroke="#FAF9F6"
        strokeWidth="1.4"
        strokeLinecap="square"
      />
      <rect x="7.4" y="7.4" width="4.2" height="4.2" fill="#FAF9F6" />
      <rect x="7.4" y="20.4" width="4.2" height="4.2" fill="#FAF9F6" />
      <rect x="20.4" y="13.9" width="4.2" height="4.2" fill="#DE9C7A" />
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
          <span className="text-[14px] font-semibold tracking-[-0.02em] text-ink-950">
            RBAC Graph Auditor
          </span>
          <span className="mt-1 hidden font-mono text-[8.5px] uppercase tracking-[0.18em] text-ink-400 sm:block">
            continuous access control
          </span>
        </span>
      ) : null}
    </span>
  );
}
