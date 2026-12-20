import { Link } from 'react-router-dom';
import { buttonClass } from '../components/ui/controls';

/** Fallback page for SPA paths without a server document route. */
export function PlaceholderPage({ title }: { title: string }) {
  return (
    <div className="mx-auto w-full max-w-[720px] px-4 py-16 sm:px-6">
      <p className="text-[13px]/[18px] font-medium tracking-[0.08em] text-muted uppercase">404</p>
      <h1 className="mt-2 text-2xl/[32px] font-semibold tracking-[-0.02em] text-ink">{title}</h1>
      <p className="mt-2 text-sm/[22px] text-muted">
        That path is not a Repoint screen. Check the URL, or open your dashboard to manage links.
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link to="/" className={buttonClass('secondary', 'lg')}>
          Back home
        </Link>
        <Link to="/dashboard" className={buttonClass('primary', 'lg')}>
          Open dashboard
        </Link>
      </div>
    </div>
  );
}
