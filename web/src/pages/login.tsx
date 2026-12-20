import { Link } from 'react-router-dom';
import Authentication1 from '../components/techa/app-ui/authentication/Authentication1.js';
import { ThemeToggle } from '../components/ui/theme-toggle';
import { useSession } from '../lib/session';

/** Boot state the server attaches to a failed sign-in (meta tag, never inline script). */
function bootLoginError(): string | null {
  const meta = document.querySelector('meta[name="repoint-state"]');
  if (!meta) return null;
  try {
    const state = JSON.parse(meta.getAttribute('content') ?? '{}') as { loginError?: string };
    return state.loginError ?? null;
  } catch {
    return null;
  }
}

/** Standalone sign-in page: the card is the whole screen, outside the app shell. */
export function LoginPage() {
  const { me, loading } = useSession();
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-bg text-ink">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(60rem_32rem_at_50%_-12%,color-mix(in_oklab,var(--color-accent)_14%,transparent),transparent_72%)]"
      />
      <header className="relative z-10 mx-auto flex h-16 w-full max-w-[1120px] items-center justify-between px-4 sm:px-6">
        <Link to="/" className="inline-flex items-center gap-2.5 rounded-control">
          <span
            aria-hidden="true"
            className="flex size-8 items-center justify-center rounded-control bg-accent text-sm font-semibold text-accent-ink"
          >
            R
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.015em]">Repoint</span>
        </Link>
        <ThemeToggle />
      </header>
      <main className="relative z-10 flex flex-1 items-start justify-center px-4 py-8 sm:items-center sm:py-12">
        <div className="w-full max-w-[420px]">
          <Authentication1
            oauthConfigured={loading ? true : (me?.oauthConfigured ?? true)}
            loginError={bootLoginError()}
          />
        </div>
      </main>
      <footer className="relative z-10 px-4 pb-6 text-center text-[13px]/[18px] text-muted">
        One stable link. Whatever target is current.
      </footer>
    </div>
  );
}
