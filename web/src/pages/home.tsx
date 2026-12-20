import { Link } from 'react-router-dom';
import Cta1 from '../components/techa/blocks/cta/Cta1.js';
import Features6 from '../components/techa/blocks/features/Features6.js';
import Footer1 from '../components/techa/blocks/footer/Footer1.js';
import HeroSection36 from '../components/techa/blocks/hero-section/HeroSection36.js';
import HowItWorks4 from '../components/techa/blocks/how-it-works/HowItWorks4.js';
import { buttonClass } from '../components/ui/controls';
import { ThemeToggle } from '../components/ui/theme-toggle';
import { useSession } from '../lib/session';

/**
 * The marketing page, assembled from vendored @techa/blocks sections:
 * hero -> features -> how it works -> CTA -> footer. It sits outside the app
 * shell on purpose; the footer block is the page footer.
 */
export function HomePage() {
  const { me, loading } = useSession();
  const signedIn = Boolean(me?.user);

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-ink">
      <header className="sticky top-0 z-40 border-b border-border/80 bg-bg/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-[1120px] items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" aria-label="Repoint home" className="inline-flex items-center gap-2.5 rounded-control">
            <span
              aria-hidden="true"
              className="flex size-8 items-center justify-center rounded-control bg-accent text-sm font-semibold text-accent-ink"
            >
              R
            </span>
            <span className="text-[15px] font-semibold tracking-[-0.015em]">Repoint</span>
          </Link>
          <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-2">
            <Link to="/docs" className="nav-link hidden sm:inline-flex">
              Docs
            </Link>
            {loading ? (
              <span className="nav-link invisible" aria-hidden="true">
                Dashboard
              </span>
            ) : signedIn ? (
              <Link to="/dashboard" className={buttonClass('primary', 'md')}>
                <span className="sm:hidden">Dashboard</span>
                <span className="hidden sm:inline">Open dashboard</span>
              </Link>
            ) : (
              <Link to="/login" className={buttonClass('primary', 'md')}>
                Sign in
              </Link>
            )}
            <span className="ml-1">
              <ThemeToggle />
            </span>
          </nav>
        </div>
      </header>
      <main className="flex-1">
        <HeroSection36 />
        <Features6 />
        <HowItWorks4 />
        <Cta1 />
      </main>
      <Footer1 />
    </div>
  );
}
