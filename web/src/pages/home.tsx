import Cta1 from '../components/techa/blocks/cta/Cta1.js';
import Features6 from '../components/techa/blocks/features/Features6.js';
import Footer1 from '../components/techa/blocks/footer/Footer1.js';
import HeroSection36 from '../components/techa/blocks/hero-section/HeroSection36.js';
import HowItWorks4 from '../components/techa/blocks/how-it-works/HowItWorks4.js';

/**
 * The marketing page, assembled from vendored @techa/blocks sections:
 * hero -> features -> how it works -> CTA -> footer. It sits outside the app
 * shell on purpose; the footer block is the page footer.
 */
export function HomePage() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <header className="mx-auto flex h-14 w-full max-w-[1400px] items-center justify-between px-4 sm:h-16 sm:px-6 lg:px-8">
        <a href="/" aria-label="Repoint home" className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="flex size-8 items-center justify-center rounded-[var(--rb-r-sm,6px)] bg-[var(--rb-accent,oklch(20.5%_0_0))] text-[14px]/[16px] font-[450] text-[var(--rb-accent-fg,oklch(100%_0_0))] dark:bg-[var(--rb-accent,oklch(100%_0_0))] dark:text-[var(--rb-accent-fg,oklch(20.5%_0_0))]"
          >
            R
          </span>
          <span className="text-[16px]/[20px] font-[450] tracking-[-0.015em]">Repoint</span>
        </a>
        <nav aria-label="Primary" className="flex items-center gap-1">
          <a
            href="/dashboard"
            className="inline-flex h-8 items-center rounded-[var(--rb-r-sm,6px)] px-2 text-[14px]/[16px] font-[450] text-neutral-900/80 hover:bg-neutral-900/5 hover:text-neutral-900 dark:text-neutral-100/80 dark:hover:bg-neutral-100/5 dark:hover:text-neutral-100"
          >
            Dashboard
          </a>
          <a
            href="/docs"
            className="inline-flex h-8 items-center rounded-[var(--rb-r-sm,6px)] px-2 text-[14px]/[16px] font-[450] text-neutral-900/80 hover:bg-neutral-900/5 hover:text-neutral-900 dark:text-neutral-100/80 dark:hover:bg-neutral-100/5 dark:hover:text-neutral-100"
          >
            Docs
          </a>
        </nav>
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
