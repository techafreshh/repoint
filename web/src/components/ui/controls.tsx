import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import type { Health } from '../../api/types';

/**
 * Repoint's own primitives in the techa-ui visual language: neutral surfaces,
 * --rb-* accent/radius tokens, 8px controls. Vendored techa components are used
 * where their structure matches a screen; these keep every screen consistent.
 */

function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

const BUTTON_BASE =
  'relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[var(--rb-r-sm,6px)] font-[450] transition-[color,background-color,border-color,box-shadow,scale,filter] duration-[120ms] ease-[cubic-bezier(0.2,0,0,1)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rb-accent,oklch(20.5%_0_0))] dark:focus-visible:outline-[var(--rb-accent,oklch(100%_0_0))]';

const BUTTON_VARIANTS = {
  primary:
    'bg-[var(--rb-accent,oklch(20.5%_0_0))] text-[var(--rb-accent-fg,oklch(100%_0_0))] shadow-[inset_0_1px_0_-1px_rgb(255_255_255/0.2),inset_0_-1px_0_-1px_rgb(0_0_0/0.3)] hover:not-disabled:brightness-110 active:shadow-[inset_0_1px_2px_rgb(0_0_0/0.32)] dark:bg-[var(--rb-accent,oklch(100%_0_0))] dark:text-[var(--rb-accent-fg,oklch(20.5%_0_0))]',
  secondary:
    'border border-neutral-900/12 bg-white text-neutral-900 shadow-[0_1px_2px_-1px_rgb(0_0_0/0.12)] hover:not-disabled:border-neutral-900/32 hover:not-disabled:bg-neutral-900/3 active:shadow-[inset_0_1px_2px_rgb(0_0_0/0.12)] dark:border-neutral-100/14 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:not-disabled:border-neutral-100/32 dark:hover:not-disabled:bg-neutral-100/3',
  ghost:
    'bg-transparent text-neutral-900/80 hover:not-disabled:bg-neutral-900/5 hover:not-disabled:text-neutral-900 active:bg-neutral-900/8 dark:text-neutral-100/80 dark:hover:not-disabled:bg-neutral-100/5 dark:hover:not-disabled:text-neutral-100 dark:active:bg-neutral-100/8',
  danger:
    'bg-[oklch(55%_0.2_26)] text-white hover:not-disabled:brightness-110 active:shadow-[inset_0_1px_2px_rgb(0_0_0/0.32)] dark:bg-[oklch(65.2%_0.219_26)] dark:text-neutral-950',
} as const;

const BUTTON_SIZES = {
  sm: 'h-7 px-2.5 text-[13px]/[16px]',
  md: 'h-8 px-4 text-[14px]/[16px]',
  lg: 'h-10 px-5 text-[14px]/[16px]',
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

const LABEL = 'text-[14px]/[16px] font-[450] text-neutral-900 dark:text-neutral-100';
const HINT = 'mt-1 text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66';
const FIELD =
  'relative flex h-8 w-full min-w-0 items-center rounded-[var(--rb-r-sm,6px)] border border-neutral-900/12 bg-white text-[14px]/[16px] font-[450] text-neutral-900 shadow-[0_1px_2px_-1px_rgb(0_0_0/0.12)] transition-[border-color,box-shadow,background-color] duration-[120ms] ease-[cubic-bezier(0.2,0,0,1)] placeholder:text-neutral-900/66 hover:not-focus:not-disabled:border-neutral-900/32 focus:border-[var(--rb-accent,oklch(20.5%_0_0))] focus:ring-3 focus:ring-neutral-900/8 focus:outline-none disabled:cursor-not-allowed disabled:border-neutral-900/8 disabled:text-neutral-900/40 aria-[invalid=true]:border-[oklch(60%_0.236_26)] dark:border-neutral-100/14 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-100/66 dark:hover:not-focus:not-disabled:border-neutral-100/32 dark:focus:border-[var(--rb-accent,oklch(100%_0_0))] dark:focus:ring-neutral-100/8 dark:aria-[invalid=true]:border-[oklch(65.2%_0.219_26)]';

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
        {optional && <span className="font-normal text-neutral-900/66 dark:text-neutral-100/66"> (optional)</span>}
      </label>
      <input
        id={id}
        className={cx('mt-1.5 px-3', FIELD, className)}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        aria-errormessage={errorId}
        {...props}
      />
      {hint && (
        <p id={hintId} className={HINT}>
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-[13px]/[18px] text-[oklch(51%_0.18_26)] dark:text-[oklch(76%_0.14_26)]">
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
    <div
      {...rest}
      className={cx(
        'relative min-w-0 overflow-hidden rounded-[var(--rb-r-lg,10px)] border border-neutral-900/10 bg-white text-neutral-900 dark:border-neutral-100/14 dark:bg-neutral-900 dark:text-neutral-100',
        className,
      )}
    >
      {children}
    </div>
  );
}

const HEALTH_LABEL: Record<Health, string> = { ok: 'ok', warn: 'warn', error: 'error', unknown: 'unknown' };

export function HealthBadge({ health }: { health: Health }) {
  const tone =
    health === 'ok'
      ? 'border-[oklch(60%_0.14_150)]/40 text-[oklch(45%_0.12_150)] dark:text-[oklch(78%_0.12_150)]'
      : health === 'warn'
        ? 'border-[oklch(70%_0.15_70)]/50 text-[oklch(49%_0.1_68)] dark:text-[oklch(80%_0.13_68)]'
        : health === 'error'
          ? 'border-[oklch(60%_0.236_26)]/40 text-[oklch(51%_0.18_26)] dark:text-[oklch(76%_0.14_26)]'
          : 'border-neutral-900/16 text-neutral-900/66 dark:border-neutral-100/16 dark:text-neutral-100/66';
  return (
    <span
      className={cx(
        'inline-flex h-5 shrink-0 items-center rounded-full border px-2 text-[12px]/[16px] font-[450] tabular-nums',
        tone,
      )}
    >
      {HEALTH_LABEL[health]}
    </span>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'warn' | 'ok' }) {
  const tones = {
    neutral: 'border-neutral-900/16 text-neutral-900/80 dark:border-neutral-100/16 dark:text-neutral-100/80',
    warn: 'border-[oklch(70%_0.15_70)]/50 text-[oklch(49%_0.1_68)] dark:text-[oklch(80%_0.13_68)]',
    ok: 'border-[oklch(60%_0.14_150)]/40 text-[oklch(45%_0.12_150)] dark:text-[oklch(78%_0.12_150)]',
  } as const;
  return (
    <span
      className={cx(
        'inline-flex h-5 shrink-0 items-center rounded-full border px-2 font-mono text-[12px]/[16px] font-[450] tabular-nums',
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}

export function Alert({
  tone,
  title,
  children,
  role = 'note',
}: {
  tone: 'danger' | 'warning' | 'note' | 'success';
  title?: string;
  children: ReactNode;
  role?: 'alert' | 'note' | 'status';
}) {
  const tones = {
    danger:
      'border-[oklch(60%_0.236_26)]/40 bg-[oklch(60%_0.236_26)]/6 text-[oklch(51%_0.18_26)] dark:border-[oklch(65.2%_0.219_26)]/40 dark:bg-[oklch(65.2%_0.219_26)]/10 dark:text-[oklch(76%_0.14_26)]',
    warning:
      'border-[oklch(70%_0.15_70)]/50 bg-[oklch(70%_0.15_70)]/8 text-[oklch(49%_0.1_68)] dark:border-[oklch(80%_0.13_68)]/40 dark:bg-[oklch(80%_0.13_68)]/10 dark:text-[oklch(80%_0.13_68)]',
    note: 'border-neutral-900/12 bg-neutral-900/4 text-neutral-900/80 dark:border-neutral-100/14 dark:bg-neutral-100/4 dark:text-neutral-100/80',
    success:
      'border-[oklch(60%_0.14_150)]/40 bg-[oklch(60%_0.14_150)]/6 text-[oklch(45%_0.12_150)] dark:border-[oklch(78%_0.12_150)]/40 dark:bg-[oklch(78%_0.12_150)]/10 dark:text-[oklch(78%_0.12_150)]',
  } as const;
  return (
    <div role={role} className={cx('rounded-[var(--rb-r-sm,6px)] border px-3 py-2 text-[13px]/[18px]', tones[tone])}>
      {title && <p className="font-[450]">{title}</p>}
      <div className={title ? 'mt-0.5' : undefined}>{children}</div>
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
        <div className="flex size-9 items-center justify-center rounded-[var(--rb-r-sm,6px)] border border-neutral-900/12 text-neutral-900/66 dark:border-neutral-100/14 dark:text-neutral-100/66">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className="size-4">
            <path d="M10 14a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07L11.4 5.53" />
            <path d="M14 10a5 5 0 0 0-7.07 0L4.1 12.83a5 5 0 0 0 7.07 7.07l1.42-1.42" />
          </svg>
        </div>
        <div>
          <p className="text-[16px]/[24px] font-[450]">{title}</p>
          <p className="mt-1 max-w-[60ch] text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
            {description}
          </p>
        </div>
        {action}
      </div>
    </Card>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cx(
        'animate-pulse rounded-[var(--rb-r-xs,4px)] bg-neutral-900/8 motion-reduce:animate-none dark:bg-neutral-100/8',
        className,
      )}
    />
  );
}

export { cx, FIELD, LABEL, HINT };
