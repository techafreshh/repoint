import type { ApiRequestError } from '../../api/client';
import type { FilterErrorBody, HitsResponse, RawHitRow } from '../../api/types';
import { Alert, Badge, Skeleton, buttonClass, cx } from '../../components/ui/controls';
import { formatHitTimestamp, truncateVisitorHash } from '../../lib/format';
import { FilterBar, type AppliedFilters } from './filter-bar';

interface HitsSectionProps {
  data: HitsResponse | null;
  filterError: FilterErrorBody | null;
  error: ApiRequestError | null;
  loading: boolean;
  onApply(filters: AppliedFilters): void;
  onReset(): void;
}

function Row({ hit }: { hit: RawHitRow }) {
  const cell = 'mt-2 block min-w-0 sm:mt-0 sm:table-cell sm:px-2 sm:py-3';
  const label = 'text-[13px]/[18px] text-neutral-900/66 sm:hidden dark:text-neutral-100/66';
  return (
    <tr
      data-hit-row
      data-hit-version={hit.version}
      data-hit-hash={hit.visitorHash ?? ''}
      data-hit-bot={hit.bot ? '1' : '0'}
      data-hit-duplicate={hit.duplicate ? '1' : '0'}
      className={cx(
        'block min-w-0 border-b border-neutral-900/8 p-4 last:border-b-0 sm:table-row sm:p-0 dark:border-neutral-100/8',
        hit.bot && 'bg-neutral-900/4 dark:bg-neutral-100/4',
      )}
    >
      <td className={cx('block min-w-0 sm:px-2 sm:py-3', 'sm:table-cell')}>
        <span className={label}>Timestamp</span>
        <time dateTime={hit.ts} className="block font-mono text-[13px]/[18px] whitespace-nowrap">
          {formatHitTimestamp(hit.ts)}
        </time>
      </td>
      <td className={cx(cell, 'pt-0 sm:pt-3')}>
        <span className={label}>Method</span>
        <span className="font-mono text-[13px]/[18px]">{hit.method}</span>
      </td>
      <td className={cell}>
        <span className={label}>Path</span>
        <span className="font-mono text-[13px]/[18px] break-all sm:break-normal sm:whitespace-nowrap">{hit.path}</span>
      </td>
      <td className={cell}>
        <span className={label}>Status</span>
        <span className="font-mono text-[13px]/[18px] tabular-nums">{hit.status ?? '-'}</span>
      </td>
      <td className={cell}>
        <span className={label}>Device</span>
        <span className="text-[13px]/[18px]">{hit.device ?? '-'}</span>
      </td>
      <td className={cell}>
        <span className={label}>Bot</span>
        {hit.bot ? (
          <span data-hit-bot-label>
            <Badge>{hit.bot}</Badge>
          </span>
        ) : (
          <span className="text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">Human</span>
        )}
      </td>
      <td className={cell}>
        <span className={label}>Version</span>
        <Badge>v{hit.version}</Badge>
      </td>
      <td className={cell}>
        <span className={label}>Duplicate</span>
        {hit.duplicate ? (
          <span data-hit-duplicate-label>
            <Badge tone="warn">Duplicate</Badge>
          </span>
        ) : (
          <span className="text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">-</span>
        )}
      </td>
      <td className={cell}>
        <span className={label}>Visitor hash</span>
        <span className="font-mono text-[13px]/[18px] whitespace-nowrap" title={hit.visitorHash ?? ''}>
          {truncateVisitorHash(hit.visitorHash)}
        </span>
      </td>
    </tr>
  );
}

export function HitsSection({ data, filterError, error, loading, onApply, onReset }: HitsSectionProps) {
  const barFilters = data?.filters ?? (filterError ? { from: filterError.extent.from, to: filterError.extent.to, kind: 'all' as const, version: null, active: true } : null);
  const versions = data?.versions ?? filterError?.versions ?? [];

  return (
    <section id="raw-hits" aria-labelledby="raw-hits-heading" aria-busy={loading} className="min-w-0 scroll-mt-20">
      <details open className="group min-w-0 overflow-hidden rounded-[var(--rb-r-lg,10px)] border border-neutral-900/10 bg-white dark:border-neutral-100/14 dark:bg-neutral-900">
        <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-2 p-4 select-none hover:bg-neutral-900/3 sm:p-5 dark:hover:bg-neutral-100/3">
          <h2 id="raw-hits-heading" className="text-[20px]/[24px] font-[450] tracking-[-0.015em]">Raw hits</h2>
          <span className="text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">Newest first · UTC</span>
        </summary>

        <div className="border-t border-neutral-900/8 p-4 sm:p-5 dark:border-neutral-100/8">
          <p className="max-w-[70ch] text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
            Every request that reached the redirect, bots and 30-second repeats included and labeled.
            The export carries the whole log, not just the rows below.
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {data ? (
              <>
                <a className={buttonClass('secondary')} href={data.exports.csv} data-export="csv">Export CSV</a>
                <a className={buttonClass('secondary')} href={data.exports.json} data-export="json">Export JSON</a>
              </>
            ) : (
              <>
                <button type="button" className={buttonClass('secondary')} disabled aria-describedby="raw-hits-export-reason" data-export="csv">Export CSV</button>
                <button type="button" className={buttonClass('secondary')} disabled aria-describedby="raw-hits-export-reason" data-export="json">Export JSON</button>
              </>
            )}
          </div>
          {(error || filterError) && (
            <p id="raw-hits-export-reason" className="mt-1 text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">
              Fix the filters or reload the page before exporting.
            </p>
          )}

          {barFilters && (
            <FilterBar
              idPrefix="raw-hits"
              submitLabel="Filter hits"
              filters={barFilters}
              versions={versions}
              active={barFilters.active}
              errorField={filterError?.field ?? null}
              errorId="raw-hits-filter-error"
              kindLabels={{ all: 'All', human: 'Humans', bot: 'Bots' }}
              onApply={onApply}
              onReset={onReset}
            />
          )}

          {loading && !data ? (
            <div className="mt-3 space-y-2">
              {[0, 1, 2].map((index) => (
                <div key={index} className="rounded-[var(--rb-r-sm,6px)] border border-neutral-900/10 p-3 dark:border-neutral-100/14">
                  <Skeleton className="h-3 w-1/3" />
                  <Skeleton className="mt-2 h-3 w-2/3" />
                </div>
              ))}
            </div>
          ) : null}

          {(error || filterError) && (
            <div id="raw-hits-filter-error" role="alert" className="mt-3">
              <Alert tone="danger" title="Could not load raw hits">
                {filterError?.message ?? 'The raw hit query failed. Reload the page to try again.'}
                <p className="mt-1">
                  <button type="button" onClick={onReset} className="underline underline-offset-2">Reset filters</button>{' '}
                  or reload the page. Analytics and the repoint form still work.
                </p>
              </Alert>
            </div>
          )}

          {data && data.total === 0 && (
            <div data-raw-hits-empty className="mt-3 rounded-[var(--rb-r-sm,6px)] border border-dashed border-neutral-900/16 p-6 dark:border-neutral-100/16">
              <p className="text-[16px]/[24px] font-[450]">No raw hits</p>
              <p className="mt-1 max-w-[60ch] text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
                {data.filteredEmpty
                  ? 'This link has hits outside the selected filters. Widen the date range, pick another kind or target version.'
                  : 'Once someone opens the short link, every request that reaches the redirect is logged here - bot previews and 30-second repeats included, labeled and never hidden.'}
              </p>
            </div>
          )}

          {data && data.total > 0 && (
            <>
              <p
                className="mt-3 text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66"
                data-raw-hits-count
                data-raw-hits-shown={data.shown}
                data-raw-hits-total={data.total}
              >
                Showing <span className="font-mono tabular-nums">{data.shown}</span> of{' '}
                <span className="font-mono tabular-nums">{data.total}</span> hits
                {data.truncated && ' - export for the rest'}
              </p>
              <div className="mt-3 min-w-0 overflow-x-auto">
                <table className="block w-full text-left text-[14px]/[20px] sm:table">
                  <caption className="sr-only">Raw hits for this link, newest first</caption>
                  <thead className="hidden border-b border-neutral-900/8 bg-neutral-900/4 sm:table-header-group dark:border-neutral-100/8 dark:bg-neutral-100/4">
                    <tr>
                      {['Timestamp', 'Method', 'Path', 'Status', 'Device', 'Bot', 'Version', 'Duplicate', 'Visitor hash'].map((column) => (
                        <th key={column} scope="col" className="px-2 py-3 font-[450]">{column}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="block sm:table-row-group">
                    {data.rows.map((hit, index) => (
                      <Row key={`${hit.ts}-${index}`} hit={hit} />
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </details>
    </section>
  );
}
