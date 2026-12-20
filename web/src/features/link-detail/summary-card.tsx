import type { LinkDetailResponse } from '../../api/types';
import { Badge, Card, HealthBadge } from '../../components/ui/controls';
import { formatTimestamp } from '../../lib/format';
import { QrActions } from '../links/qr-actions';

function repointsLabel(link: LinkDetailResponse['link']): string {
  if (link.repointsLeft === null) return 'Unlimited repoints';
  return `${link.repointsLeft} of ${link.repointLimit} repoints left`;
}

/** The owner-facing header of a link: URL, live target, allowance, expiry. */
export function SummaryCard({ link, slug }: { link: LinkDetailResponse['link']; slug: string }) {
  return (
    <section aria-labelledby="summary-heading" className="mt-6 min-w-0">
      <Card className="p-5 sm:p-6">
        <h2 id="summary-heading" className="sr-only">Link summary</h2>
        <dl className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0 sm:col-span-2">
            <dt className="text-[14px]/[16px] text-neutral-900/66 dark:text-neutral-100/66">Short URL</dt>
            <dd className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
              <a
                href={link.shortUrl}
                className="inline-flex min-h-10 max-w-full items-center font-mono text-[14px]/[20px] break-all text-[var(--rb-accent)] underline-offset-4 hover:underline sm:min-h-0"
              >
                {link.shortUrl}
              </a>
              <QrActions slug={slug} />
            </dd>
          </div>

          <div className="min-w-0 sm:col-span-2">
            <dt className="text-[14px]/[16px] text-neutral-900/66 dark:text-neutral-100/66">Current target</dt>
            <dd className="mt-1">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="min-w-0 font-mono text-[14px]/[20px] break-all">
                  {link.target?.url ?? 'No active target'}
                </span>
                <HealthBadge health={link.target?.health ?? 'unknown'} />
                {link.target?.version != null && <Badge>v{link.target.version}</Badge>}
              </div>
              {link.target?.healthDetail && (
                <p className="mt-1 text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
                  {link.target.healthDetail}
                </p>
              )}
            </dd>
          </div>

          <div className="min-w-0">
            <dt className="text-[14px]/[16px] text-neutral-900/66 dark:text-neutral-100/66">Repoints</dt>
            <dd
              className="mt-1 font-mono text-[14px]/[20px]"
              data-repoints-left={link.repointsLeft ?? ''}
              data-repoint-limit={link.repointLimit ?? ''}
            >
              {repointsLabel(link)}
            </dd>
          </div>

          {link.expiresAt && (
            <div className="min-w-0">
              <dt className="text-[14px]/[16px] text-neutral-900/66 dark:text-neutral-100/66">Expiry</dt>
              <dd className="mt-1">
                {link.expired ? (
                  <Badge>Expired</Badge>
                ) : (
                  <Badge tone="warn">Expires {formatTimestamp(link.expiresAt)}</Badge>
                )}
              </dd>
            </div>
          )}
        </dl>
      </Card>
    </section>
  );
}
