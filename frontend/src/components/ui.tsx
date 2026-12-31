import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { Loader2, type LucideIcon } from 'lucide-react';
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
    'border border-accent-600 bg-accent-600 text-canvas hover:border-accent-700 hover:bg-accent-700 active:border-accent-800 active:bg-accent-800',
  secondary:
    'border border-line-strong bg-raised text-ink-900 hover:border-ink-500 hover:bg-mist active:bg-line',
  ghost:
    'border border-transparent text-ink-500 hover:bg-mist hover:text-ink-950 active:bg-line',
  danger:
    'border border-critical/40 bg-critical/10 text-critical hover:border-critical/60 hover:bg-critical/15 active:bg-critical/20',
  success:
    'border border-safe/40 bg-safe/10 text-safe hover:border-safe/60 hover:bg-safe/15 active:bg-safe/20',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 rounded-md px-2.5 text-xs',
  md: 'h-9 gap-1.5 rounded-md px-3.5 text-[13px]',
  lg: 'h-10 gap-2 rounded-md px-4 text-[13px]',
  icon: 'h-8 w-8 rounded-md',
};

export function buttonClass(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className?: string,
): string {
  return cn(
    'inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:cursor-not-allowed disabled:opacity-45',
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
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      ) : Icon ? (
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      ) : null}
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Inputs                                                                     */
/* -------------------------------------------------------------------------- */

export const inputClass =
  'w-full rounded-md border border-line-strong bg-canvas px-3 py-2 text-[13px] text-ink-950 placeholder:text-ink-400 outline-none transition-colors focus:border-accent-500 focus:ring-2 focus:ring-accent-500/20 disabled:cursor-not-allowed disabled:opacity-50';

export const selectClass =
  'h-9 rounded-md border border-line-strong bg-raised px-3 pr-8 text-[13px] text-ink-950 outline-none transition-colors focus:border-accent-500 focus:ring-2 focus:ring-accent-500/20';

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
        className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400"
        aria-hidden="true"
      />
      <input ref={ref} className={cn(inputClass, 'pl-9', className)} {...rest} />
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/* Tags and badges                                                            */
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
        'inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase leading-none tracking-[0.1em]',
        meta.badgeClass,
        className,
      )}
    >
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
  return (
    <span
      className={cn(
        'inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase leading-none tracking-[0.08em]',
        meta.badgeClass,
        className,
      )}
    >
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
        'inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase leading-none tracking-[0.1em]',
        meta.badgeClass,
        className,
      )}
    >
      {meta.label}
    </span>
  );
}

const SOURCE_META: Record<string, { label: string; short: string }> = {
  demo: { label: 'Demo dataset', short: 'DEMO' },
  upload_json: { label: 'JSON upload', short: 'JSON' },
  upload_csv: { label: 'CSV upload', short: 'CSV' },
  upload_pdf: { label: 'PDF upload', short: 'PDF' },
  connector_aws_iam: { label: 'AWS IAM connector', short: 'AWS' },
  connector_github_org: { label: 'GitHub connector', short: 'GH' },
};

export function sourceLabel(source: string): string {
  if (source === 'demo') return 'Demo dataset';
  if (source === 'upload_json') return 'JSON upload';
  if (source === 'upload_csv') return 'CSV upload';
  if (source === 'upload_pdf') return 'PDF upload';
  if (source === 'connector_aws_iam') return 'AWS IAM connector';
  if (source === 'connector_github_org') return 'GitHub connector';
  return source;
}

export function SourceBadge({ source, className }: { source: string; className?: string }) {
  const meta = SOURCE_META[source] ?? { label: source, short: source.toUpperCase() };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded border border-line-strong bg-raised px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase leading-none tracking-[0.1em] text-ink-500',
        className,
      )}
      title={meta.label}
    >
      {meta.short}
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
        'flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-end sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0">
        {eyebrow ? <div className="eyebrow mb-1.5">{eyebrow}</div> : null}
        <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.03em] text-ink-950 sm:text-[26px]">
          {title}
        </h1>
        {description ? (
          <div className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-500">{description}</div>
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
  return <Loader2 className={cn('h-3.5 w-3.5 animate-spin', className)} aria-hidden="true" />;
}

function SkeletonBar({ className }: { className?: string }) {
  return <div className={cn('skeleton h-3 rounded', className)} />;
}

/**
 * Structural skeleton loader: mirrors the cadence of a dashboard (header, metric tiles, rows)
 * instead of a bare spinner, so layout does not jump when data arrives.
 */
export function LoadingBlock({
  label = 'Loading…',
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn('panel min-h-[220px] overflow-hidden p-5', className)}
      role="status"
      aria-live="polite"
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <SkeletonBar className="w-24" />
            <SkeletonBar className="h-5 w-52 bg-mist" />
          </div>
          <div className="skeleton h-8 w-28 rounded-md" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="rounded-md border border-line bg-raised/60 p-3.5">
              <SkeletonBar className="w-16" />
              <div className="skeleton mt-3 h-6 w-12 rounded" />
              <SkeletonBar className="mt-2.5 w-20 opacity-70" />
            </div>
          ))}
        </div>
        <div className="rounded-md border border-line">
          {[0, 1, 2, 3].map((index) => (
            <div
              key={index}
              className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0"
            >
              <div className="skeleton h-2 w-2 shrink-0 rounded-full" />
              <SkeletonBar className="w-1/3" />
              <SkeletonBar className="ml-auto hidden w-24 sm:block" />
              <SkeletonBar className="w-12" />
            </div>
          ))}
        </div>
      </div>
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
        'panel border-critical/25 border-l-2 border-l-critical px-5 py-5 sm:px-6',
        className,
      )}
      role="alert"
    >
      <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-critical">
        Request failed
      </div>
      <div className="mt-1.5 text-[15px] font-semibold tracking-tight text-ink-950">{title}</div>
      <div className="mt-1 max-w-xl text-[13px] leading-relaxed text-ink-500">{message}</div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-4">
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
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-md border border-dashed border-line-strong bg-paper/60 px-6 py-10 text-center sm:px-10',
        className,
      )}
    >
      {Icon ? (
        <span className="mb-3 flex h-9 w-9 items-center justify-center rounded-md border border-line bg-raised text-ink-500">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      ) : null}
      <h3 className="text-[14px] font-semibold tracking-tight text-ink-900">{title}</h3>
      {description ? (
        <div className="mt-1.5 max-w-lg text-[12.5px] leading-relaxed text-ink-500">{description}</div>
      ) : null}
      {children ? <div className="mt-4 flex flex-wrap items-center justify-center gap-2">{children}</div> : null}
    </div>
  );
}

type NoticeTone = 'success' | 'warning' | 'error' | 'info';

const NOTICE_TONES: Record<NoticeTone, string> = {
  success: 'border-safe/25 bg-safe/10 text-ink-900',
  warning: 'border-high/25 bg-high/10 text-ink-900',
  error: 'border-critical/30 bg-critical/10 text-ink-900',
  info: 'border-line bg-raised text-ink-800',
};

const NOTICE_RAILS: Record<NoticeTone, string> = {
  success: 'border-l-safe',
  warning: 'border-l-high',
  error: 'border-l-critical',
  info: 'border-l-ink-500',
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
  return (
    <div
      className={cn(
        'flex items-start gap-3 rounded-md border border-l-2 px-4 py-3 text-[13px]',
        NOTICE_RAILS[tone],
        NOTICE_TONES[tone],
        className,
      )}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <div className="min-w-0 flex-1">
        {title ? <div className="font-semibold">{title}</div> : null}
        {children ? (
          <div className={cn('text-[12.5px] leading-relaxed text-ink-700', title ? 'mt-0.5' : null)}>
            {children}
          </div>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-line bg-mist px-1.5 py-0.5 font-mono text-[10px] text-ink-500">
      {children}
    </kbd>
  );
}
