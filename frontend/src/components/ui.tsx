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
    'border border-accent-600 bg-accent-600 text-paper hover:border-accent-700 hover:bg-accent-700 active:border-accent-800 active:bg-accent-800',
  secondary:
    'border border-line-strong bg-paper text-ink-900 hover:border-ink-900 hover:bg-raised active:bg-mist',
  ghost: 'border border-transparent text-ink-600 hover:bg-mist hover:text-ink-950 active:bg-ink-100',
  danger:
    'border border-accent-600 bg-paper text-accent-700 hover:bg-accent-50 active:bg-accent-100',
  success:
    'border border-ink-300 bg-paper text-ink-800 hover:border-ink-600 hover:bg-mist active:bg-ink-100',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 rounded px-3 text-xs',
  md: 'h-10 gap-2 rounded px-4 text-[13px]',
  lg: 'h-11 gap-2 rounded px-5 text-[13.5px]',
  icon: 'h-9 w-9 rounded',
};

export function buttonClass(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className?: string,
): string {
  return cn(
    'inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 focus-visible:ring-offset-paper disabled:cursor-not-allowed disabled:opacity-45',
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
  'w-full rounded border border-line-strong bg-raised px-3 py-2 text-[13px] text-ink-950 placeholder:text-ink-400 outline-none transition-colors focus:border-accent-600 focus:ring-2 focus:ring-accent-600/15 disabled:cursor-not-allowed disabled:opacity-55';

export const selectClass =
  'h-10 rounded border border-line-strong bg-raised px-3 pr-8 text-[13px] text-ink-950 outline-none transition-colors focus:border-accent-600 focus:ring-2 focus:ring-accent-600/15';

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
/* Tags and badges: flat, typographic, without decorative icons               */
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
        'inline-flex items-center rounded-sm border px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase leading-none tracking-[0.1em]',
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
        'inline-flex items-center rounded-sm border bg-transparent px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase leading-none tracking-[0.08em]',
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
        'inline-flex items-center rounded-sm border px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase leading-none tracking-[0.1em]',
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
  connector_aws_iam: { label: 'AWS IAM connector', short: 'AWS' },
  connector_github_org: { label: 'GitHub connector', short: 'GH' },
};

export function sourceLabel(source: string): string {
  if (source === 'demo') return 'Demo dataset';
  if (source === 'upload_json') return 'JSON upload';
  if (source === 'upload_csv') return 'CSV upload';
  if (source === 'connector_aws_iam') return 'AWS IAM connector';
  if (source === 'connector_github_org') return 'GitHub connector';
  return source;
}

export function SourceBadge({ source, className }: { source: string; className?: string }) {
  const meta = SOURCE_META[source] ?? { label: source, short: source.toUpperCase() };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-sm border border-line-strong bg-transparent px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase leading-none tracking-[0.1em] text-ink-500',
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
        'flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0">
        {eyebrow ? <div className="eyebrow mb-2.5">{eyebrow}</div> : null}
        <h1 className="text-[26px] font-semibold leading-[1.06] tracking-[-0.03em] text-ink-950 sm:text-[32px]">
          {title}
        </h1>
        {description ? (
          <div className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-ink-500">{description}</div>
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
        'panel flex min-h-[180px] flex-col items-center justify-center gap-3 p-10 text-[13px] text-ink-500',
        className,
      )}
      role="status"
      aria-live="polite"
    >
      <Spinner className="h-4 w-4 text-ink-700" />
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
        'panel border-l-2 border-l-accent-600 px-5 py-6 sm:px-6',
        className,
      )}
      role="alert"
    >
      <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-accent-700">
        Request failed
      </div>
      <div className="mt-1.5 text-[15px] font-semibold tracking-tight text-ink-950">{title}</div>
      <div className="mt-1 max-w-xl text-[13px] leading-relaxed text-ink-600">{message}</div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-4">
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({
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
        'flex flex-col items-center justify-center rounded-md border border-dashed border-line-strong bg-transparent px-6 py-12 text-center sm:px-10',
        className,
      )}
    >
      <h3 className="text-[15px] font-semibold tracking-tight text-ink-900">{title}</h3>
      {description ? (
        <div className="mt-1.5 max-w-lg text-[13px] leading-relaxed text-ink-500">{description}</div>
      ) : null}
      {children ? <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{children}</div> : null}
    </div>
  );
}

type NoticeTone = 'success' | 'warning' | 'error' | 'info';

const NOTICE_TONES: Record<NoticeTone, string> = {
  success: 'border-ink-300 bg-paper text-ink-800',
  warning: 'border-accent-300 bg-accent-50 text-ink-900',
  error: 'border-accent-600/60 bg-accent-50 text-accent-800',
  info: 'border-line-strong bg-mist/60 text-ink-800',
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
        'flex items-start gap-3 rounded border border-l-2 px-4 py-3 text-[13px]',
        tone === 'info' && 'border-l-ink-500',
        tone === 'success' && 'border-l-ink-700',
        tone === 'warning' && 'border-l-accent-500',
        tone === 'error' && 'border-l-accent-600',
        NOTICE_TONES[tone],
        className,
      )}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <div className="min-w-0 flex-1">
        {title ? <div className="font-semibold">{title}</div> : null}
        {children ? (
          <div className={cn('text-[12.5px] leading-relaxed', title ? 'mt-0.5 opacity-90' : null)}>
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
    <kbd className="rounded-sm border border-line bg-mist px-1.5 py-0.5 font-mono text-[10px] text-ink-600">
      {children}
    </kbd>
  );
}
