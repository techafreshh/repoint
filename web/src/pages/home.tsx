import { Link } from 'react-router-dom';
import { buttonClass, Card } from '../components/ui/controls';
import { useSession } from '../lib/session';

const FEATURES = [
  {
    index: '01',
    title: 'Stable by default',
    detail: 'The URL you share never changes because a target did.',
  },
  {
    index: '02',
    title: 'Versioned targets',
    detail: 'Every repoint adds a new immutable version; old evidence stays intact.',
  },
  {
    index: '03',
    title: 'Honest evidence',
    detail: 'Clicks are attributed to the version that was live, bots labeled, never deleted.',
  },
];

export function HomePage() {
  const { me } = useSession();
  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 pt-12 pb-16 sm:px-6 sm:pt-20">
      <div className="max-w-[720px]">
        <p className="mb-3 font-mono text-[12px]/[16px] tracking-widest text-neutral-900/66 uppercase dark:text-neutral-100/66">
          Link service for hackathon teams
        </p>
        <h1 className="text-[28px]/[34px] font-[450] tracking-[-0.015em] text-balance sm:text-[36px]/[42px]">
          One stable link. Whatever target is current.
        </h1>
        <p className="mt-4 max-w-[60ch] text-[16px]/[26px] text-neutral-900/72 dark:text-neutral-100/72">
          Share a submission URL once, then repoint it when the demo, deck or recording changes. Every
          target is kept as an immutable version so you can tell what was live when someone clicked.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          {me?.user ? (
            <Link to="/dashboard" className={buttonClass('primary', 'lg')}>
              Open dashboard
            </Link>
          ) : (
            <a href="/auth/github" className={buttonClass('primary', 'lg')}>
              Sign in with GitHub
            </a>
          )}
          <Link to="/docs" className={buttonClass('ghost', 'lg')}>
            Read the docs
          </Link>
        </div>
      </div>

      <div className="mt-14 grid gap-4 sm:grid-cols-3">
        {FEATURES.map((feature) => (
          <Card key={feature.index} className="p-5">
            <p className="font-mono text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">
              {feature.index}
            </p>
            <h2 className="mt-3 text-[16px]/[24px] font-[450]">{feature.title}</h2>
            <p className="mt-1.5 text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
              {feature.detail}
            </p>
          </Card>
        ))}
      </div>

      <div className="mt-14 flex flex-wrap items-center justify-between gap-4 rounded-[var(--rb-r-lg,10px)] border border-neutral-900/10 bg-neutral-900/3 px-5 py-6 dark:border-neutral-100/14 dark:bg-neutral-100/3">
        <div className="min-w-0">
          <p className="text-[16px]/[24px] font-[450]">Ready to share one link instead of five?</p>
          <p className="mt-1 text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
            Sign in with GitHub - no password, no extra account.
          </p>
        </div>
        <a href="/auth/github" className={buttonClass('primary', 'lg')}>
          Get started
        </a>
      </div>
    </div>
  );
}
