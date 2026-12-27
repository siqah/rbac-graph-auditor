import { cn } from '../lib/utils';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={cn('h-8 w-8', className)}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="9" fill="url(#logo-bg)" />
      <rect x="0.5" y="0.5" width="31" height="31" rx="8.5" stroke="rgba(255,255,255,0.12)" />
      <path
        d="M10.5 11.5 15.2 21M21.5 11.5 16.8 21M12.5 10h7"
        stroke="#94a3b8"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.85"
      />
      <circle cx="9.5" cy="10.5" r="3" fill="#22d3ee" />
      <circle cx="22.5" cy="10.5" r="3" fill="#a78bfa" />
      <circle cx="16" cy="22.5" r="3.4" fill="#fb7185" />
      <circle cx="16" cy="22.5" r="1.2" fill="#4c0519" />
      <defs>
        <linearGradient id="logo-bg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#101c31" />
          <stop offset="1" stopColor="#070c16" />
        </linearGradient>
      </defs>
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
          <span className="text-[15px] font-semibold tracking-tight text-white">
            RBAC Graph Auditor
          </span>
          <span className="mt-0.5 font-mono text-[9.5px] uppercase tracking-[0.22em] text-slate-500">
            access control intelligence
          </span>
        </span>
      ) : null}
    </span>
  );
}
