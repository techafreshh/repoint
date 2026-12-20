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
  const remaining = link.repointsLeft;
  const limit = link.repointLimit;
  const meter =
    remaining !== null && limit !== null && limit > 0
      ? Array.from({ length: limit }, (_, index) => index < remaining)
      : null;

  return (
    <section aria-labelledby="summary-heading" className="mt-6 min-w-0">
      <Card className="overflow-hidden">
        <h2 id="summary-heading" className="sr-only">
          Link summary
        </h2>

        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border bg-surface-2/40 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-[12px]/[16px] font-medium tracking-[0.06em] text-muted uppercase">Short URL</p>
            <a
              href={link.shortUrl}
              className="mt-1 inline-flex max-w-full items-center font-mono text-base/[24px] font-medium break-all text-accent underline-offset-4 hover:underline sm:text-lg/[26px]"
            >
              {link.shortUrl}
            </a>
          </div>
          <QrActions slug={slug} />
        </div>

        <dl className="grid min-w-0 gap-0 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="min-w-0 border-b border-border px-5 py-4 sm:col-span-2 sm:border-r lg:col-span-1 lg:border-b-0 sm:px-6">
            <dt className="text-[13px]/[18px] text-muted">Current target</dt>
            <dd className="mt-1.5 min-w-0">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="min-w-0 font-mono text-sm/[20px] break-all text-ink">
                  {link.target?.url ?? 'No active target'}
                </span>
                <HealthBadge health={link.target?.health ?? 'unknown'} />
                {link.target?.version != null && <Badge>v{link.target.version}</Badge>}
              </div>
              {link.target?.healthDetail && (
                <p className="mt-1.5 text-[13px]/[18px] text-muted">{link.target.healthDetail}</p>
              )}
            </dd>
          </div>

          <div className="min-w-0 border-b border-border px-5 py-4 sm:border-b-0 sm:border-r sm:px-6 lg:border-b-0">
            <dt className="text-[13px]/[18px] text-muted">Repoints</dt>
            <dd className="mt-1.5">
              <p
                className="font-mono text-sm/[20px] text-ink"
                data-repoints-left={link.repointsLeft ?? ''}
                data-repoint-limit={link.repointLimit ?? ''}
              >
                {repointsLabel(link)}
              </p>
              {meter && (
                <div className="mt-2 flex items-center gap-1" aria-hidden="true">
                  {meter.map((filled, index) => (
                    <span
                      key={index}
                      className={`h-1.5 w-6 rounded-full ${filled ? 'bg-accent' : 'bg-border'}`}
                    />
                  ))}
                </div>
              )}
            </dd>
          </div>

          <div className="min-w-0 px-5 py-4 sm:px-6">
            <dt className="text-[13px]/[18px] text-muted">Expiry</dt>
            <dd className="mt-1.5">
              {link.expiresAt ? (
                link.expired ? (
                  <Badge>Expired</Badge>
                ) : (
                  <Badge tone="warn">Expires {formatTimestamp(link.expiresAt)}</Badge>
                )
              ) : (
                <span className="text-[13px]/[18px] text-muted">Never</span>
              )}
            </dd>
          </div>
        </dl>
      </Card>
    </section>
  );
}
