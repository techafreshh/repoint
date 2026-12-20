import { useTheme } from '../../lib/theme';

/** Shared theme button for the marketing header and the standalone login page. */
export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const dark = theme === 'dark';
  return (
    <button
      type="button"
      data-theme-toggle
      onClick={toggle}
      aria-label={dark ? 'Light theme' : 'Dark theme'}
      aria-pressed={dark}
      className="inline-flex size-10 shrink-0 items-center justify-center rounded-control border border-border bg-surface text-muted transition-colors duration-150 ease-out hover:border-border-strong hover:text-ink motion-reduce:transition-none sm:size-9"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className="size-4">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 3a9 9 0 0 0 0 18Z" fill="currentColor" stroke="none" />
      </svg>
    </button>
  );
}
