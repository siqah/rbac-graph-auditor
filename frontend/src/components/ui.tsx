import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import {
  CircleAlert,
  CircleCheck,
  FileJson,
  FileSpreadsheet,
  Info,
  Loader2,
  Sparkles,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import {
  FINDING_TYPE_META,
  SENSITIVITY_META,
  SEVERITY_META,
} from '../lib/presentation';
import type { FindingType, Sensitivity, Severity } from '../lib/types';
import { cn } from '../lib/utils';

/* -------------------------------------------------------------------------- */
/* Buttons                                                                    */
/* -------------------------------------------------------------------------- */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-accent-400 text-ink-950 shadow-[0_10px_30px_-12px_rgba(34,211,238,0.65)] hover:bg-accent-300 active:bg-accent-500',
  secondary:
    'border border-white/10 bg-white/[0.04] text-slate-100 hover:border-white/20 hover:bg-white/[0.08]',
  ghost: 'text-slate-300 hover:bg-white/[0.06] hover:text-white',
  danger:
    'border border-rose-400/30 bg-rose-500/10 text-rose-200 hover:border-rose-400/50 hover:bg-rose-500/20',
  success:
    'border border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:border-emerald-400/50 hover:bg-emerald-500/20',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 rounded-lg px-3 text-xs',
  md: 'h-10 gap-2 rounded-xl px-4 text-sm',
  lg: 'h-12 gap-2.5 rounded-xl px-5 text-[15px]',
  icon: 'h-9 w-9 rounded-lg',
};

export function buttonClass(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className?: string,
): string {
  return cn(
    'inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium transition duration-150 disabled:cursor-not-allowed disabled:opacity-50',
    BUTTON_VARIANTS[variant],
    BUTTON_SIZES[size],
    className,
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: LucideIcon;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon: Icon,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClass(variant, size, className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : Icon ? (
        <Icon className={size === 'lg' ? 'h-[18px] w-[18px]' : 'h-4 w-4'} aria-hidden="true" />
      ) : null}
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Inputs                                                                     */
/* -------------------------------------------------------------------------- */

export const inputClass =
  'w-full rounded-xl border border-white/10 bg-ink-900/70 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 outline-none transition focus:border-accent-400/60 focus:ring-2 focus:ring-accent-400/20 disabled:cursor-not-allowed disabled:opacity-60';

export const selectClass =
  'h-10 rounded-xl border border-white/10 bg-ink-900/80 px-3 pr-8 text-sm text-slate-100 outline-none transition focus:border-accent-400/60 focus:ring-2 focus:ring-accent-400/20';

interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  icon?: LucideIcon;
}

export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(function TextInput(
  { icon: Icon, className, ...rest },
  ref,
) {
  if (!Icon) {
    return <input ref={ref} className={cn(inputClass, className)} {...rest} />;
  }
  return (
    <div className="relative">
      <Icon
        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
        aria-hidden="true"
      />
      <input ref={ref} className={cn(inputClass, 'pl-10', className)} {...rest} />
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/* Badges                                                                     */
/* -------------------------------------------------------------------------- */

export function SeverityBadge({
  severity,
  className,
}: {
  severity: Severity;
  className?: string;
}) {
  const meta = SEVERITY_META[severity];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider',
        meta.badgeClass,
        className,
      )}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: meta.color }}
        aria-hidden="true"
      />
      {meta.label}
    </span>
  );
}

export function FindingTypeBadge({
  type,
  short = false,
  className,
}: {
  type: FindingType;
  short?: boolean;
  className?: string;
}) {
  const meta = FINDING_TYPE_META[type];
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium',
        meta.badgeClass,
        className,
      )}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {short ? meta.shortLabel : meta.label}
    </span>
  );
}

export function SensitivityBadge({
  sensitivity,
  className,
}: {
  sensitivity: Sensitivity;
  className?: string;
}) {
  const meta = SENSITIVITY_META[sensitivity];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider',
        meta.badgeClass,
        className,
      )}
    >
      {meta.label}
    </span>
  );
}

const SOURCE_META: Record<string, { label: string; className: string; icon: LucideIcon }> = {
  demo: {
    label: 'Demo dataset',
    className: 'border-violet-400/25 bg-violet-500/10 text-violet-200',
    icon: Sparkles,
  },
  upload_json: {
    label: 'JSON upload',
    className: 'border-cyan-400/25 bg-cyan-500/10 text-cyan-200',
    icon: FileJson,
  },
  upload_csv: {
    label: 'CSV upload',
    className: 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200',
    icon: FileSpreadsheet,
  },
};

export function sourceLabel(source: string): string {
  if (source === 'demo') return 'Demo dataset';
  if (source === 'upload_json') return 'JSON upload';
  if (source === 'upload_csv') return 'CSV upload';
  return source;
}

export function SourceBadge({ source, className }: { source: string; className?: string }) {
  const meta = SOURCE_META[source] ?? {
    label: source,
    className: 'border-slate-500/30 bg-slate-500/10 text-slate-300',
    icon: FileJson,
  };
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium',
        meta.className,
        className,
      )}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {meta.label}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Page header                                                                */
/* -------------------------------------------------------------------------- */

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0">
        {eyebrow ? <div className="eyebrow mb-2">{eyebrow}</div> : null}
        <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-[28px]">{title}</h1>
        {description ? (
          <div className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-400">{description}</div>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* States & notices                                                           */
/* -------------------------------------------------------------------------- */

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('h-4 w-4 animate-spin', className)} aria-hidden="true" />;
}

export function LoadingBlock({
  label = 'Loading…',
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'panel flex min-h-[220px] flex-col items-center justify-center gap-3 p-10 text-sm text-slate-400',
        className,
      )}
      role="status"
      aria-live="polite"
    >
      <Spinner className="h-6 w-6 text-accent-300" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorBlock({
  title = 'Could not load this view',
  message,
  onRetry,
  className,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'panel flex flex-col items-center justify-center gap-3 border-rose-400/20 px-6 py-12 text-center',
        className,
      )}
      role="alert"
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-rose-400/25 bg-rose-500/10 text-rose-300">
        <CircleAlert className="h-5 w-5" aria-hidden="true" />
      </div>
      <div>
        <div className="text-sm font-semibold text-slate-100">{title}</div>
        <div className="mx-auto mt-1 max-w-md text-sm text-slate-400">{message}</div>
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  children,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'panel flex flex-col items-center justify-center px-6 py-12 text-center sm:px-10',
        className,
      )}
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-accent-400/20 bg-accent-400/10 text-accent-300">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold text-slate-100">{title}</h3>
      {description ? (
        <div className="mt-2 max-w-lg text-sm leading-relaxed text-slate-400">{description}</div>
      ) : null}
      {children ? <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">{children}</div> : null}
    </div>
  );
}

type NoticeTone = 'success' | 'warning' | 'error' | 'info';

const NOTICE_TONES: Record<
  NoticeTone,
  { container: string; icon: string; Icon: LucideIcon }
> = {
  success: {
    container: 'border-emerald-400/25 bg-emerald-500/[0.07] text-emerald-100',
    icon: 'text-emerald-300',
    Icon: CircleCheck,
  },
  warning: {
    container: 'border-amber-400/25 bg-amber-500/[0.07] text-amber-100',
    icon: 'text-amber-300',
    Icon: TriangleAlert,
  },
  error: {
    container: 'border-rose-400/25 bg-rose-500/[0.07] text-rose-100',
    icon: 'text-rose-300',
    Icon: CircleAlert,
  },
  info: {
    container: 'border-cyan-400/25 bg-cyan-500/[0.07] text-cyan-50',
    icon: 'text-cyan-300',
    Icon: Info,
  },
};

export function Notice({
  tone = 'info',
  title,
  children,
  action,
  className,
}: {
  tone?: NoticeTone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const meta = NOTICE_TONES[tone];
  const Icon = meta.Icon;
  return (
    <div
      className={cn('flex items-start gap-3 rounded-xl border px-4 py-3 text-sm', meta.container, className)}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', meta.icon)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title ? <div className="font-semibold">{title}</div> : null}
        {children ? <div className={cn('text-[13px] leading-relaxed', title ? 'mt-0.5 opacity-90' : null)}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
      {children}
    </kbd>
  );
}
