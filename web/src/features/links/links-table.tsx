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

const SLUG_LINK =
  'min-w-0 truncate font-mono text-sm font-medium text-accent underline-offset-4 hover:underline';

/** One link per row from sm up; the same fields stack into cards below it. */
export function LinksTable({ items }: { items: LinkListItem[] }) {
  const wide = useMediaQuery('(min-width: 640px)');
  return (
    <Card className="mt-3 overflow-hidden">
      {wide ? (
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm/[20px]">
            <caption className="sr-only">Your links</caption>
            <thead>
              <tr className="border-b border-border bg-surface-2/60 text-[12px]/[16px] font-medium tracking-[0.04em] text-muted uppercase">
                <th scope="col" className="px-4 py-2.5 font-medium">Link</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Current target</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Repoints left</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Health</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Human clicks</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">QR</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr
                  key={item.slug}
                  data-link-row
                  data-slug={item.slug}
                  className="border-b border-border align-middle transition-colors duration-150 ease-out last:border-b-0 hover:bg-surface-2/60 motion-reduce:transition-none"
                >
                  <td className="px-4 py-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <Link to={`/links/${encodeURIComponent(item.slug)}`} className={SLUG_LINK}>
                        {item.slug}
                      </Link>
                      <VersionAndExpiry item={item} />
                    </div>
                  </td>
                  <td className="max-w-[34ch] px-4 py-3">
                    <span
                      className="block truncate font-mono text-[13px]/[18px] text-muted"
                      title={item.targetUrl ?? undefined}
                    >
                      {item.targetUrl ?? 'No active target'}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[13px]/[18px] tabular-nums text-ink">
                    {item.repointsRemaining === null ? 'Unlimited' : item.repointsRemaining}
                  </td>
                  <td className="px-4 py-3">
                    <HealthBadge health={item.health} />
                  </td>
                  <td
                    className="px-4 py-3 text-right font-mono text-sm tabular-nums text-ink"
                    data-human-clicks={item.humanClicks}
                  >
                    {item.humanClicks}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <QrActions slug={item.slug} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((item) => (
            <li key={item.slug} data-link-row data-slug={item.slug} className="min-w-0 p-4">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Link to={`/links/${encodeURIComponent(item.slug)}`} className={`${SLUG_LINK} break-all`}>
                  {item.slug}
                </Link>
                <VersionAndExpiry item={item} />
              </div>
              <p
                className="mt-2 truncate font-mono text-[13px]/[18px] text-muted"
                title={item.targetUrl ?? undefined}
              >
                {item.targetUrl ?? 'No active target'}
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]/[18px]">
                <div className="flex items-center gap-2">
                  <dt className="sr-only">Health</dt>
                  <dd>
                    <HealthBadge health={item.health} />
                  </dd>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <dt className="text-muted">Repoints left</dt>
                  <dd className="font-mono tabular-nums text-ink">
                    {item.repointsRemaining === null ? 'Unlimited' : item.repointsRemaining}
                  </dd>
                </div>
                <div className="col-span-2 flex items-center justify-between gap-2 border-t border-border pt-2">
                  <dt className="text-muted">Human clicks</dt>
                  <dd className="font-mono tabular-nums text-ink" data-human-clicks={item.humanClicks}>
                    {item.humanClicks}
                  </dd>
                </div>
              </dl>
              <div className="mt-3">
                <QrActions slug={item.slug} compact />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
