import { Link, useParams, useSearchParams } from 'react-router-dom';
import type { AnalyticsResponse, FilterErrorBody, HitsResponse, LinkDetailResponse } from '../../api/types';
import { Card, Skeleton } from '../../components/ui/controls';
import { useApi } from '../../lib/use-api';
import { AnalyticsSection } from './analytics-section';
import { DeleteLinkDialog } from './delete-dialog';
import type { AppliedFilters } from './filter-bar';
import { HistoryTable } from './history-table';
import { HitsSection } from './hits-section';
import { RepointForm } from './repoint-form';
import { SummaryCard } from './summary-card';

function filterErrorOf(error: unknown): FilterErrorBody | null {
  const body = (error as { body?: unknown } | null)?.body as FilterErrorBody | null | undefined;
  return body && body.error === 'invalid_filters' ? body : null;
}

function DetailSkeleton() {
  return (
    <Card className="mt-6 space-y-3 p-6">
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-1/4" />
    </Card>
  );
}

export function LinkDetailPage() {
  const { slug = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.toString();
  const suffix = query ? `?${query}` : '';
  const encoded = encodeURIComponent(slug);

  const detail = useApi<LinkDetailResponse>(`/api/links/${encoded}`);
  const analytics = useApi<AnalyticsResponse>(`/api/links/${encoded}/analytics${suffix}`);
  const hits = useApi<HitsResponse>(`/api/links/${encoded}/hits${suffix}`);

  function applyFilters(next: AppliedFilters): void {
    const params = new URLSearchParams();
    if (next.from) params.set('from', next.from);
    if (next.to) params.set('to', next.to);
    params.set('kind', next.kind);
    if (next.version) params.set('version', next.version);
    setSearchParams(params);
  }

  function resetFilters(): void {
    setSearchParams(new URLSearchParams());
  }

  if (detail.error) {
    const status = detail.error.status;
    const copy =
      status === 404
        ? { heading: 'Link not found', message: 'That link does not exist.' }
        : status === 403
          ? { heading: 'Not your link', message: 'You can only open links you own.' }
          : status === 401
            ? { heading: 'Sign in required', message: 'Sign in to open this link.' }
            : { heading: 'Could not load the link', message: 'Reload the page to try again.' };
    return (
      <div className="mx-auto w-full max-w-[720px] px-4 py-16 sm:px-6">
        <p className="font-mono text-[12px]/[16px] tracking-widest text-neutral-900/66 uppercase dark:text-neutral-100/66">
          {status === 0 ? 'Error' : status}
        </p>
        <h1 className="mt-2 text-[24px]/[32px] font-[450] tracking-[-0.015em]">{copy.heading}</h1>
        <p className="mt-3 text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">{copy.message}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/" className="text-[14px]/[20px] underline underline-offset-4">Back home</Link>
          <Link to="/dashboard" className="text-[14px]/[20px] underline underline-offset-4">Open dashboard</Link>
        </div>
      </div>
    );
  }

  if (!detail.data) {
    return (
      <div className="mx-auto w-full max-w-[1120px] px-4 py-8 sm:px-6 sm:py-10">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="mt-3 h-8 w-64" />
        <DetailSkeleton />
        <DetailSkeleton />
      </div>
    );
  }

  const link = detail.data.link;
  const analyticsFilterError = analytics.error ? filterErrorOf(analytics.error) : null;
  const hitsFilterError = hits.error ? filterErrorOf(hits.error) : null;

  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 py-8 sm:px-6 sm:py-10">
      <nav aria-label="Breadcrumb" className="min-w-0">
        <ol className="flex flex-wrap items-center gap-1.5 text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
          <li>
            <Link to="/dashboard" className="text-[var(--rb-accent)] underline-offset-4 hover:underline">Dashboard</Link>
          </li>
          <li aria-hidden="true" className="font-mono">/</li>
          <li className="min-w-0">
            <span aria-current="page" className="block font-mono break-all text-neutral-900 dark:text-neutral-100">
              {link.slug}
            </span>
          </li>
        </ol>
      </nav>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[12px]/[16px] tracking-widest text-neutral-900/66 uppercase dark:text-neutral-100/66">
            Link detail
          </p>
          <h1 className="mt-1 font-mono text-[24px]/[32px] font-[450] tracking-[-0.015em] break-all">{link.slug}</h1>
        </div>
        <p className="min-w-0 text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
          Owner <span className="font-mono break-all text-neutral-900 dark:text-neutral-100">{link.ownerLogin}</span>
        </p>
      </div>

      <SummaryCard link={link} slug={link.slug} />

      <div className="mt-6 space-y-6">
        <RepointForm
          link={link}
          onRepointed={() => {
            detail.reload();
            analytics.reload();
            hits.reload();
          }}
        />

        <AnalyticsSection
          data={analytics.data}
          filterError={analyticsFilterError}
          error={analytics.error && !analyticsFilterError ? analytics.error : null}
          loading={analytics.loading}
          onApply={applyFilters}
          onReset={resetFilters}
        />

        <HitsSection
          data={hits.data}
          filterError={hitsFilterError}
          error={hits.error && !hitsFilterError ? hits.error : null}
          loading={hits.loading}
          onApply={applyFilters}
          onReset={resetFilters}
        />

        <HistoryTable history={detail.data.history} slug={link.slug} hasRepoints={detail.data.hasRepoints} />

        <DeleteLinkDialog slug={link.slug} />
      </div>
    </div>
  );
}
