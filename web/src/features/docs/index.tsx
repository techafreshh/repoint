import { Link } from 'react-router-dom';
import { Card, PageHeader } from '../../components/ui/controls';

interface DocsEntry {
  to: string;
  title: string;
  promise: string;
}

const ENTRIES: DocsEntry[] = [
  {
    to: '/docs/analytics',
    title: 'Analytics',
    promise: 'What a click proves, what it cannot, and how human, bot and duplicate are counted.',
  },
  {
    to: '/docs/export',
    title: 'Raw export',
    promise: 'The whole filtered hit log as CSV or JSON, with every field explained.',
  },
  {
    to: '/docs/privacy',
    title: 'Privacy',
    promise: 'What is stored about visitors and accounts, what is never stored, and how long it lives.',
  },
  {
    to: '/docs/abuse',
    title: 'Abuse contact',
    promise: 'Who to contact about a link, what to include, and what an operator can do.',
  },
  {
    to: '/docs/design',
    title: 'Design reference',
    promise: 'The tokens, type scale, components and states every Repoint screen reuses.',
  },
];

/** The docs front door: one card per document, no content of its own. */
export function DocsIndexPage() {
  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow="Docs"
        title="Documentation"
        description="What Repoint measures, what it stores, how to take the raw log with you and how to report abuse - plus the design reference behind every screen."
      />
      <ul aria-label="Documentation index" className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ENTRIES.map((entry) => (
          <li key={entry.to} className="min-w-0">
            <Link
              to={entry.to}
              className="group block h-full rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <Card className="h-full p-5 transition-colors duration-150 ease-out group-hover:border-border-strong motion-reduce:transition-none">
                <h2 className="text-base/[24px] font-semibold text-ink group-hover:underline group-hover:underline-offset-4">
                  {entry.title}
                </h2>
                <p className="mt-1.5 text-sm/[22px] text-muted">{entry.promise}</p>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
