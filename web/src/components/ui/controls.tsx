import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import type { Health } from '../../api/types';

/**
 * Repoint's own primitives in the techa-ui visual language. They read the
 * DESIGN.md semantic tokens (bg-surface, border-border, text-ink, ...) so the
 * whole SPA stays on one palette, type scale and radius scale.
 */

function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

const BUTTON_BASE =
  'relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap transition-colors duration-150 ease-out select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none';

const BUTTON_VARIANTS = {
  primary: 'bg-accent text-accent-ink hover:bg-accent-hover active:bg-accent-hover',
  secondary:
    'border border-border bg-surface text-ink hover:border-border-strong hover:bg-surface-2 active:bg-surface-2',
  ghost: 'bg-transparent text-muted hover:bg-surface-2 hover:text-ink active:bg-surface-2',
  danger: 'bg-danger text-accent-ink hover:bg-danger/90 active:bg-danger/90',
} as const;

const BUTTON_SIZES = {
  sm: 'h-9 px-3 text-[13px] sm:h-7 sm:px-2.5',
  md: 'h-10 px-4 text-sm sm:h-8 sm:px-3 sm:text-[13px]',
  lg: 'h-11 px-5 text-sm sm:h-10 sm:px-4',
} as const;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof BUTTON_VARIANTS;
  size?: keyof typeof BUTTON_SIZES;
}

export function Button({ variant = 'secondary', size = 'md', className, ...props }: ButtonProps) {
  return <button className={cx(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className)} {...props} />;
}

export function buttonClass(
  variant: keyof typeof BUTTON_VARIANTS = 'secondary',
  size: keyof typeof BUTTON_SIZES = 'md',
  className?: string,
): string {
  return cx(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className);
}

const LABEL = 'block text-sm leading-[18px] font-medium text-ink';
const HINT = 'mt-1.5 text-[13px] leading-5 text-muted';
const FIELD =
  'h-10 w-full min-w-0 rounded-control border border-border bg-surface px-3 text-base text-ink transition-colors duration-150 ease-out placeholder:text-muted/70 hover:border-border-strong focus:border-accent focus:ring-2 focus:ring-accent/30 focus:outline-none disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-muted aria-[invalid=true]:border-danger aria-[invalid=true]:focus:border-danger aria-[invalid=true]:focus:ring-danger/30 motion-reduce:transition-none sm:h-9 sm:text-sm';

export interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: ReactNode;
  error?: ReactNode;
  optional?: boolean;
  /** Explicit error element id for contracts that predate the field (e.g. `expires-error`). */
  errorId?: string;
}

export function Field({ label, hint, error, optional, id, errorId: explicitErrorId, className, ...props }: FieldProps) {
  const hintId = id && hint ? `${id}-hint` : undefined;
  const errorId = explicitErrorId ?? (id && error ? `${id}-error` : undefined);
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={LABEL}>
        {label}
        {optional && <span className="font-normal text-muted"> (optional)</span>}
      </label>
      <input
        id={id}
        className={cx('mt-1.5', FIELD, className)}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        aria-errormessage={errorId}
        {...props}
      />
      {hint && (
        <p id={hintId} className={cx(HINT, 'max-w-[64ch]')}>
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-[13px]/[18px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function Card({
  children,
  className,
  ...rest
}: { children: ReactNode; className?: string } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cx('card relative min-w-0', className)}>
      {children}
    </div>
  );
}

const HEALTH_LABEL: Record<Health, string> = { ok: 'ok', warn: 'warn', error: 'error', unknown: 'unknown' };

const HEALTH_TONE: Record<Health, string> = {
  ok: 'border-success/30 bg-success/10 text-success',
  warn: 'border-warning/30 bg-warning/10 text-warning',
  error: 'border-danger/30 bg-danger/10 text-danger',
  unknown: 'border-border bg-surface-2 text-muted',
};

export function HealthBadge({ health }: { health: Health }) {
  return (
    <span
      data-health={health}
      className={cx(
        'inline-flex h-5 shrink-0 items-center rounded-full border px-2 font-mono text-[13px] leading-none tabular-nums',
        HEALTH_TONE[health],
      )}
    >
      {HEALTH_LABEL[health]}
    </span>
  );
}

const BADGE_TONES = {
  neutral: 'border-border bg-surface-2 text-muted',
  warn: 'border-warning/30 bg-warning/10 text-warning',
  ok: 'border-success/30 bg-success/10 text-success',
  danger: 'border-danger/30 bg-danger/10 text-danger',
} as const;

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: keyof typeof BADGE_TONES;
  className?: string;
}) {
  return (
    <span
      className={cx(
        'inline-flex h-5 shrink-0 items-center rounded-full border px-2 font-mono text-[13px] leading-none font-medium tabular-nums',
        BADGE_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const ALERT_TONES = {
  danger: 'border-danger/40 bg-danger/10 text-danger',
  warning: 'border-warning/40 bg-warning/10 text-warning',
  note: 'border-border bg-surface-2 text-ink',
  success: 'border-success/40 bg-success/10 text-success',
} as const;

export function Alert({
  tone,
  title,
  children,
  role = 'note',
}: {
  tone: keyof typeof ALERT_TONES;
  title?: string;
  children: ReactNode;
  role?: 'alert' | 'note' | 'status';
}) {
  return (
    <div role={role} className={cx('rounded-control border px-3 py-2.5 text-sm', ALERT_TONES[tone])}>
      {title && <p className="font-medium">{title}</p>}
      <div className={cx(title && 'mt-0.5', tone === 'note' && 'text-muted')}>{children}</div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Card className="p-6 sm:p-8">
      <div className="flex flex-col items-start gap-3">
        <div className="flex size-10 items-center justify-center rounded-control border border-border bg-surface-2 text-muted">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true" className="size-5">
            <path d="M10 14a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07L11.4 5.53" strokeLinecap="round" />
            <path d="M14 10a5 5 0 0 0-7.07 0L4.1 12.83a5 5 0 0 0 7.07 7.07l1.42-1.42" strokeLinecap="round" />
          </svg>
        </div>
        <div>
          <p className="text-base leading-6 font-semibold text-ink">{title}</p>
          <p className="mt-1 max-w-[60ch] text-sm leading-5 text-muted">{description}</p>
        </div>
        {action}
      </div>
    </Card>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx('skeleton', className)} />;
}

/**
 * Page header used by every app screen: small eyebrow, title, optional
 * description and a right-aligned slot for page-level actions.
 */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[13px]/[18px] font-medium tracking-[0.08em] text-muted uppercase">{eyebrow}</p>
        <h1 className="mt-1 text-2xl/[32px] font-semibold tracking-[-0.02em] break-all text-ink">{title}</h1>
        {description && <p className="mt-2 max-w-[72ch] text-sm/[22px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export { cx, FIELD, LABEL, HINT };
