import { NavLink, Outlet } from 'react-router-dom';

interface DocsNavItem {
  to: string;
  label: string;
  end?: boolean;
}

const DOCS_NAV: DocsNavItem[] = [
  { to: '/docs', label: 'Overview', end: true },
  { to: '/docs/analytics', label: 'Analytics' },
  { to: '/docs/export', label: 'Raw export' },
  { to: '/docs/privacy', label: 'Privacy' },
  { to: '/docs/abuse', label: 'Abuse contact' },
  { to: '/docs/design', label: 'Design reference' },
];

/**
 * Docs chrome only: the wrapped section navigation and the outlet. Each
 * document owns its own content, so this file never grows with a new page.
 */
export function DocsLayout() {
  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 py-8 sm:px-6 sm:py-10">
      <nav aria-label="Documentation" className="flex flex-wrap gap-2 border-b border-border pb-4">
        {DOCS_NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              [
                'inline-flex h-10 items-center rounded-control border px-3 text-[13px] font-medium transition-colors duration-150 ease-out motion-reduce:transition-none sm:h-8',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                isActive
                  ? 'border-accent bg-accent/10 font-semibold text-ink'
                  : 'border-border bg-surface text-muted hover:border-border-strong hover:text-ink',
              ].join(' ')
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-8">
        <Outlet />
      </div>
    </div>
  );
}
