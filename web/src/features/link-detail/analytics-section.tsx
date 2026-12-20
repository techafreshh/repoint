import type { ApiRequestError } from '../../api/client';
import type { AnalyticsResponse, FilterErrorBody } from '../../api/types';
import { Alert, Card, Skeleton, cx } from '../../components/ui/controls';
import { formatTimestamp } from '../../lib/format';
import { AnalyticsChart } from './analytics-chart';
import { buildChart } from './chart';
import { FilterBar, type AppliedFilters } from './filter-bar';

interface AnalyticsSectionProps {
  data: AnalyticsResponse | null;
  filterError: FilterErrorBody | null;
  error: ApiRequestError | null;
  loading: boolean;
  onApply(filters: AppliedFilters): void;
  onReset(): void;
}

function Stat({ label, value, attribute, hint }: { label: string; value: number; attribute: string; hint: string }) {
  return (
    <Card className="min-w-0 p-4">
      <p className="text-[14px]/[16px] text-neutral-900/66 dark:text-neutral-100/66">{label}</p>
      <p
        className="mt-1 font-mono text-[32px]/[36px] font-[450] tabular-nums"
        {...{ [attribute]: value }}
      >
        {value}
      </p>
      <p className="mt-1 text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">{hint}</p>
    </Card>
  );
}

export function AnalyticsSection({ data, filterError, error, loading, onApply, onReset }: AnalyticsSectionProps) {
  const filters = data?.filters ?? null;
  const fallbackFilters = filterError
    ? {
        from: filterError.extent.from,
        to: filterError.extent.to,
        kind: 'human' as const,
        version: null,
        active: true,
      }
    : null;
  const barFilters = filters ?? fallbackFilters;
  const versions = data?.versions ?? filterError?.versions ?? [];
  const chart = data
    ? buildChart({
        kind: data.filters.kind,
        unit: data.unit,
        buckets: data.buckets,
        markers: data.markers,
        selectedVersion: data.filters.version,
        range: { from: data.filters.from, to: data.filters.to },
      })
    : null;

  return (
    <section id="analytics" aria-labelledby="analytics-heading" aria-busy={loading} className="min-w-0 scroll-mt-20">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="analytics-heading" className="text-[20px]/[24px] font-[450] tracking-[-0.015em]">Analytics</h2>
        <p className="min-w-0 text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
          Times are UTC
          {data && (
            <>
              {' · '}
              <span className="font-mono">
                {formatTimestamp(data.filters.from)} - {formatTimestamp(data.filters.to)}
              </span>
            </>
          )}
        </p>
      </div>

      {barFilters && (
        <FilterBar
          idPrefix="analytics"
          submitLabel="Apply filters"
          filters={barFilters}
          versions={versions}
          active={barFilters.active}
          errorField={filterError?.field ?? null}
          errorId="analytics-filter-error"
          kindLabels={{ human: 'Humans', bot: 'Bots', all: 'All (stacked)' }}
          onApply={onApply}
          onReset={onReset}
        />
      )}

      {loading && !data ? (
        <Card className="mt-3 space-y-3 p-4">
          <Skeleton className="h-3 w-1/4" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-3 w-1/2" />
        </Card>
      ) : null}

      {(error || filterError) && (
        <div id="analytics-filter-error" role="alert" className="mt-3">
          <Alert tone="danger" title="Could not load analytics">
            {filterError?.message ?? 'The analytics query failed. Reload the page to try again.'}
            <p className="mt-1">
              <button type="button" onClick={onReset} className="underline underline-offset-2">
                Reset filters
              </button>{' '}
              or reload the page. The repoint form and target history below still work.
            </p>
          </Alert>
        </div>
      )}

      {data && !data.hasHits && (
        <Card className="mt-3 p-6" data-analytics-empty>
          <p className="text-[16px]/[24px] font-[450]">No clicks yet</p>
          <p className="mt-1 max-w-[60ch] text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
            Once someone opens the short link, each request that reaches the redirect appears here as a
            click - bot previews and 30-second repeats included, labeled separately.
          </p>
          <p className="mt-3 max-w-[60ch] text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
            {data.caveat}
          </p>
        </Card>
      )}

      {data && data.hasHits && (
        <>
          <dl data-analytics-summary className="mt-3 grid min-w-0 gap-3 sm:grid-cols-3">
            <Stat label="Human clicks" value={data.summary.human} attribute="data-human-clicks" hint="Not bot-labeled, not a 30-second repeat." />
            <Stat label="Bot hits" value={data.summary.bot} attribute="data-bot-hits" hint="Preview unfurlers and crawlers, labeled best-effort." />
            <Stat label="Duplicates" value={data.summary.duplicate} attribute="data-duplicates" hint="Same visitor hash within 30 seconds." />
          </dl>

          {data.rangeCapped && (
            <div role="note" data-analytics-range-capped className="mt-3">
              <Alert tone="note" title="Showing the last year only">
                The dashboard link count covers every retained hit, while this summary covers only the
                capped range above. Choose an explicit date range or export the raw hits to see the rest.
              </Alert>
            </div>
          )}

          {data.filteredEmpty && !data.rangeCapped && (
            <div role="status" data-analytics-filtered-empty className="mt-3">
              <Alert tone="note" title="No clicks in this range">
                This link has clicks outside the selected filters. Widen the date range or pick another
                target version.
              </Alert>
            </div>
          )}

          <Card className="mt-3 min-w-0 p-4 sm:p-5" data-analytics-chart>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[16px]/[24px] font-[450]">
                {data.filters.kind === 'human'
                  ? 'Human clicks over time'
                  : data.filters.kind === 'bot'
                    ? 'Bot hits over time'
                    : 'All hits over time'}
              </h3>
              <span className="text-[12px]/[16px] text-neutral-900/66 dark:text-neutral-100/66">
                {data.unit === 'hour' ? 'hourly' : 'daily'}
              </span>
            </div>

            <div className="mt-4 flex min-w-0 gap-2">
              <div
                data-y-axis
                data-y-axis-chars={chart?.yAxisChars ?? 1}
                aria-hidden="true"
                className="mt-2 flex h-[202px] w-max min-w-8 shrink-0 flex-col justify-between text-right font-mono text-[14px]/[16px] leading-none text-neutral-900/66 dark:text-neutral-100/66"
              >
                {(chart?.yTicks ?? [0]).map((tick) => (
                  <span key={tick} className="whitespace-nowrap">{tick}</span>
                ))}
              </div>
              <div className="min-w-0 flex-1">
                {chart && <AnalyticsChart model={chart} kind={data.filters.kind} />}
              </div>
            </div>

            <div data-chart-legend className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <Legend kind={data.filters.kind} />
            </div>

            {data.markers.length > 0 && (
              <div data-marker-legend className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
                <span className="font-sans">Swaps:</span>
                {data.markers.map((marker) => (
                  <span
                    key={marker.version}
                    data-marker-legend={`v${marker.version}`}
                    className={marker.selected ? 'text-neutral-900 dark:text-neutral-100' : undefined}
                  >
                    v{marker.version} · {formatTimestamp(marker.createdAt)}
                  </span>
                ))}
              </div>
            )}

            <p data-analytics-caveat className="mt-3 max-w-[70ch] text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
              {data.caveat}
            </p>

            <details className="mt-3 min-w-0">
              <summary className="cursor-pointer text-[14px]/[20px] font-[450]">View as table</summary>
              <div className="mt-2 min-w-0 overflow-x-auto">
                <table className="w-full min-w-[420px] text-left text-[14px]/[20px]">
                  <caption className="sr-only">Clicks per {data.unit} bucket, in UTC</caption>
                  <thead className="border-b border-neutral-900/8 bg-neutral-900/4 dark:border-neutral-100/8 dark:bg-neutral-100/4">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-[450]">Bucket</th>
                      <th scope="col" className="px-3 py-2 font-[450]">Version</th>
                      <th scope="col" className="px-3 py-2 text-right font-[450]">Human</th>
                      <th scope="col" className="px-3 py-2 text-right font-[450]">Bot</th>
                      <th scope="col" className="px-3 py-2 text-right font-[450]">Duplicate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.buckets.map((bucket) => (
                      <tr key={bucket.start} data-bucket-row className="border-b border-neutral-900/8 last:border-b-0 dark:border-neutral-100/8">
                        <td className="px-3 py-2 font-mono whitespace-nowrap">{formatTimestamp(bucket.start)}</td>
                        <td className="px-3 py-2 font-mono">{bucket.version === null ? '-' : `v${bucket.version}`}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{bucket.human}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{bucket.bot}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{bucket.duplicate}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </Card>
        </>
      )}
    </section>
  );
}

/** Legend entries for exactly the series this kind draws. */
function Legend({ kind }: { kind: AnalyticsResponse['filters']['kind'] }) {
  const entries =
    kind === 'human'
      ? [{ key: 'human', label: 'Human clicks', swatch: 'bg-chart-human' }]
      : kind === 'bot'
        ? [{ key: 'bot', label: 'Bot hits', swatch: 'bg-chart-bot' }]
        : [
            { key: 'human', label: 'Human clicks', swatch: 'bg-chart-human' },
            { key: 'bot', label: 'Bot hits', swatch: 'bg-chart-bot' },
            { key: 'duplicate', label: 'Duplicates', swatch: 'bg-chart-duplicate' },
          ];
  return (
    <>
      {entries.map((entry) => (
        <span
          key={entry.key}
          data-series={entry.key}
          data-series-visible="true"
          className="inline-flex items-center gap-2 text-[14px]/[20px]"
        >
          <span className={cx('size-2.5 shrink-0 rounded-full', entry.swatch)} aria-hidden="true" />
          <span>{entry.label}</span>
        </span>
      ))}
    </>
  );
}
