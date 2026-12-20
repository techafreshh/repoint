import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { mutationHeaders } from '../api/client';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';

function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const dark = theme === 'dark';
  return (
    <button
      type="button"
      data-theme-toggle
      onClick={toggle}
      aria-label={dark ? 'Light theme' : 'Dark theme'}
      aria-pressed={dark}
      className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--rb-r-sm,6px)] bg-transparent text-neutral-900 hover:bg-neutral-900/5 active:bg-neutral-900/8 dark:text-neutral-100 dark:hover:bg-neutral-100/5 dark:active:bg-neutral-100/8"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className="size-4">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 3a9 9 0 0 0 0 18Z" fill="currentColor" stroke="none" />
      </svg>
    </button>
  );
}

function AccountMenu() {
  const { me } = useSession();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const user = me?.user ?? null;

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function signOut() {
    // The response is a redirect to the home page, not JSON.
    await fetch('/logout', { method: 'POST', headers: mutationHeaders(), credentials: 'same-origin' });
    window.location.href = '/';
  }

  return (
    <div
      ref={root}
      className="relative"
      // Focus leaving the disclosure (Tab past the last item) closes it.
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={toggleRef}
        type="button"
        data-account-menu-toggle
        aria-expanded={open}
        aria-controls="account-menu-panel"
        aria-label="Account menu"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-neutral-900/12 bg-white text-[12px]/[16px] font-[450] text-neutral-900 dark:border-neutral-100/14 dark:bg-neutral-900 dark:text-neutral-100"
      >
        <span aria-hidden="true">{user ? user.login.slice(0, 1).toUpperCase() : '?'}</span>
      </button>
      {open && (
        <div
          id="account-menu-panel"
          className="absolute right-0 z-30 mt-2 w-64 max-w-[calc(100vw-2rem)] origin-top-right rounded-[var(--rb-r-lg,10px)] border border-neutral-900/10 bg-white p-1 text-neutral-900 shadow-[0_12px_24px_-12px_rgb(0_0_0/0.2)] dark:border-neutral-100/14 dark:bg-neutral-900 dark:text-neutral-100 dark:shadow-[0_12px_24px_-12px_rgb(0_0_0/0.6)]"
        >
          <div className="border-b border-neutral-900/8 px-2 py-2 dark:border-neutral-100/8">
            <p className="text-[12px]/[16px] text-neutral-900/66 dark:text-neutral-100/66">
              {user ? 'Signed in as' : 'Not signed in'}
            </p>
            {user && <p className="truncate text-[14px]/[16px] font-[450]">{user.login}</p>}
          </div>
          {/* Below sm the primary nav is hidden; the menu carries the same links. */}
          <div className="border-b border-neutral-900/8 p-1 sm:hidden dark:border-neutral-100/8">
            <Link to="/dashboard" className="app-menu-item" onClick={() => setOpen(false)}>
              Dashboard
            </Link>
            <Link to="/docs" className="app-menu-item" onClick={() => setOpen(false)}>
              Docs
            </Link>
          </div>
          <div className="p-1">
            {user ? (
              <>
                <Link to="/dashboard" className="app-menu-item" onClick={() => setOpen(false)}>
                  Your links
                </Link>
                <Link to="/account/sessions" className="app-menu-item" onClick={() => setOpen(false)}>
                  Sessions
                </Link>
                <button type="button" onClick={() => void signOut()} className="app-menu-item w-full text-left">
                  Sign out
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="app-menu-item" onClick={() => setOpen(false)}>
                  Sign in with GitHub
                </Link>
                {me?.devAuth && (
                  <a href="/dev-login" className="app-menu-item">
                    Continue as dev user
                  </a>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function NavItem({ to, children }: { to: string; children: ReactNode }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `inline-flex h-8 items-center rounded-[var(--rb-r-sm,6px)] px-2 text-[14px]/[16px] font-[450] transition-[background-color,color] duration-[120ms] ${
          isActive
            ? 'bg-neutral-900/9 text-neutral-900 dark:bg-neutral-100/9 dark:text-neutral-100'
            : 'text-neutral-900/80 hover:bg-neutral-900/5 hover:text-neutral-900 dark:text-neutral-100/80 dark:hover:bg-neutral-100/5 dark:hover:text-neutral-100'
        }`
      }
    >
      {children}
    </NavLink>
  );
}

/** The one shell for every SPA page: brand, primary nav, theme, account. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-[var(--rb-r-sm,6px)] focus:border focus:bg-white focus:px-3 focus:py-2 focus:text-[14px] dark:focus:bg-neutral-900"
      >
        Skip to content
      </a>
      <header className="border-b border-neutral-900/8 bg-white dark:border-neutral-100/8 dark:bg-neutral-900">
        <div className="mx-auto flex h-14 w-full max-w-[1120px] items-center justify-between gap-2 px-4 sm:h-16 sm:px-6">
          <Link to="/" aria-label="Repoint home" className="inline-flex shrink-0 items-center gap-2">
            <span
              aria-hidden="true"
              className="flex size-8 items-center justify-center rounded-[var(--rb-r-sm,6px)] bg-[var(--rb-accent,oklch(20.5%_0_0))] text-[14px]/[16px] font-[450] text-[var(--rb-accent-fg,oklch(100%_0_0))] dark:bg-[var(--rb-accent,oklch(100%_0_0))] dark:text-[var(--rb-accent-fg,oklch(20.5%_0_0))]"
            >
              R
            </span>
            <span className="text-[16px]/[20px] font-[450] tracking-[-0.015em]">Repoint</span>
          </Link>
          <nav id="primary-nav" aria-label="Primary" className="hidden items-center gap-0.5 sm:flex">
            <NavItem to="/dashboard">Dashboard</NavItem>
            <NavItem to="/docs">Docs</NavItem>
          </nav>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <AccountMenu />
          </div>
        </div>
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
      <footer className="mt-auto border-t border-neutral-900/8 bg-white dark:border-neutral-100/8 dark:bg-neutral-900">
        <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-2 px-4 py-6 text-[14px]/[20px] text-neutral-900/66 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-6 dark:text-neutral-100/66">
          <p className="max-w-[60ch]">
            Privacy: Repoint stores no raw IP addresses. Visitors are identified by a salted hash with a
            daily-rotated salt, and hits are kept only for the retention window.
          </p>
          <p className="font-mono text-[12px]/[16px]">self-hosted / SQLite</p>
        </div>
      </footer>
    </div>
  );
}
