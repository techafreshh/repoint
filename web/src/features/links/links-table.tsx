import { Link } from 'react-router-dom';
import type { LinkListItem } from '../../api/types';
import { Badge, Card, HealthBadge } from '../../components/ui/controls';
import { formatTimestamp } from '../../lib/format';
import { useMediaQuery } from '../../lib/use-media-query';
import { QrActions } from './qr-actions';

function ExpiryBadge({ item }: { item: LinkListItem }) {
  if (!item.expiresAt) return null;
  if (item.expired) {
    return (
      <span data-expiry-state="expired">
        <Badge>Expired</Badge>
      </span>
    );
  }
  return (
    <span data-expiry-state="scheduled">
      <Badge tone="warn">Expires {formatTimestamp(item.expiresAt)}</Badge>
    </span>
  );
}

function VersionAndExpiry({ item }: { item: LinkListItem }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {item.version !== null && <Badge>v{item.version}</Badge>}
      <ExpiryBadge item={item} />
    </span>
  );
}

/** One link per row from sm up; the same fields stack into cards below it. */
export function LinksTable({ items }: { items: LinkListItem[] }) {
  const wide = useMediaQuery('(min-width: 640px)');
  return (
    <Card className="mt-3">
      {wide ? (
      <table className="w-full text-left text-[14px]/[20px]">
        <caption className="sr-only">Your links</caption>
        <thead>
          <tr className="h-9 border-b border-neutral-900/8 text-[12px]/[16px] text-neutral-900/66 dark:border-neutral-100/8 dark:text-neutral-100/66">
            <th scope="col" className="px-4 font-normal">Slug</th>
            <th scope="col" className="px-4 font-normal">Current target</th>
            <th scope="col" className="px-4 font-normal">Repoints left</th>
            <th scope="col" className="px-4 font-normal">Health</th>
            <th scope="col" className="px-4 text-right font-normal">Human clicks</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr
              key={item.slug}
              data-link-row
              data-slug={item.slug}
              className="border-b border-neutral-900/8 align-middle last:border-b-0 hover:bg-neutral-900/3 dark:border-neutral-100/8 dark:hover:bg-neutral-100/3"
            >
              <td className="px-4 py-3">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Link
                    to={`/links/${encodeURIComponent(item.slug)}`}
                    className="min-w-0 truncate font-mono font-[450] text-[var(--rb-accent,oklch(20.5%_0_0))] underline-offset-4 hover:underline dark:text-[var(--rb-accent,oklch(100%_0_0))]"
                  >
                    {item.slug}
                  </Link>
                  <VersionAndExpiry item={item} />
                  <QrActions slug={item.slug} />
                </div>
              </td>
              <td className="max-w-[36ch] truncate px-4 py-3 font-mono text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">
                {item.targetUrl ?? 'No active target'}
              </td>
              <td className="px-4 py-3 font-mono tabular-nums">
                {item.repointsRemaining === null ? 'Unlimited' : item.repointsRemaining}
              </td>
              <td className="px-4 py-3"><HealthBadge health={item.health} /></td>
              <td className="px-4 py-3 text-right font-mono tabular-nums" data-human-clicks={item.humanClicks}>
                {item.humanClicks}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      ) : (
      <ul>
        {items.map((item) => (
          <li
            key={item.slug}
            data-link-row
            data-slug={item.slug}
            className="border-b border-neutral-900/8 p-4 last:border-b-0 dark:border-neutral-100/8"
          >
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Link
                to={`/links/${encodeURIComponent(item.slug)}`}
                className="min-w-0 break-all font-mono font-[450] text-[var(--rb-accent,oklch(20.5%_0_0))] dark:text-[var(--rb-accent,oklch(100%_0_0))]"
              >
                {item.slug}
              </Link>
              <VersionAndExpiry item={item} />
            </div>
            <p className="mt-2 truncate font-mono text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">
              {item.targetUrl ?? 'No active target'}
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[13px]/[18px]">
              <span className="flex items-center gap-2">
                <HealthBadge health={item.health} />
                <span className="font-mono text-neutral-900/66 dark:text-neutral-100/66">
                  {item.repointsRemaining === null ? 'Unlimited' : `${item.repointsRemaining} repoints left`}
                </span>
              </span>
              <span className="font-mono tabular-nums" data-human-clicks={item.humanClicks}>
                {item.humanClicks} clicks
              </span>
            </div>
            <div className="mt-2"><QrActions slug={item.slug} compact /></div>
          </li>
        ))}
      </ul>
      )}
    </Card>
  );
}
