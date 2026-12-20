import { Link } from 'react-router-dom';

/** Temporary page for routes whose techa-ui screen lands in a later phase. */
export function PlaceholderPage({ title }: { title: string }) {
  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 py-16 sm:px-6">
      <h1 className="text-[24px]/[32px] font-[450] tracking-[-0.015em]">{title}</h1>
      <p className="mt-2 text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
        This screen is being rebuilt with techa-ui.
      </p>
      <Link
        to="/dashboard"
        className="mt-6 inline-flex h-8 items-center rounded-[var(--rb-r-sm,6px)] border border-neutral-900/12 bg-white px-4 text-[14px]/[16px] font-[450] text-neutral-900 hover:border-neutral-900/32 dark:border-neutral-100/14 dark:bg-neutral-900 dark:text-neutral-100"
      >
        Back to the dashboard
      </Link>
    </div>
  );
}
