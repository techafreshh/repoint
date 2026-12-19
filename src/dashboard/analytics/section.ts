import type { Db } from '../../db/client.js';
import {
  parseAnalyticsFilters,
  type AnalyticsFilters,
  type AnalyticsKind,
} from '../../hits/filters.js';
import { listTargetMarkers } from '../../links/targets.js';
import { dateTimeInputValue, formatTimestamp } from '../format.js';
import { renderAnalyticsChart, type RenderedChart } from './chart.js';
import { analyticsExtent, linkHasHits, loadAnalytics } from './queries.js';

export const ANALYTICS_CAVEAT =
  'A click proves an HTTP request reached the redirect - not that the video was watched.';

export interface AnalyticsLogger {
  error(context: { err: unknown }, message: string): void;
}

export interface AnalyticsSectionInput {
  db: Db;
  linkId: number;
  slug: string;
  query: unknown;
  logger: AnalyticsLogger;
  now?: Date;
}

export interface AnalyticsKindOption {
  value: AnalyticsKind;
  label: string;
  checked: boolean;
}

export interface AnalyticsVersionOption {
  value: string;
  label: string;
  selected: boolean;
}

export interface AnalyticsFiltersView {
  action: string;
  resetHref: string;
  /** Normalized datetime-local value in UTC, not a date. */
  from: string;
  /** Normalized datetime-local value in UTC, not a date. */
  to: string;
  kindOptions: AnalyticsKindOption[];
  versionOptions: AnalyticsVersionOption[];
  active: boolean;
  /** The rejected filter, so its control can carry aria-invalid. */
  errorField: string | null;
}

export interface AnalyticsSummaryView {
  human: number;
  bot: number;
  duplicate: number;
}

export interface MarkerLegendItem {
  version: number;
  versionLabel: string;
  timestampLabel: string;
  selected: boolean;
}

export interface BucketTableRow {
  label: string;
  versionLabel: string;
  human: number;
  bot: number;
  duplicate: number;
}

export interface AnalyticsSectionView {
  state: 'error' | 'empty' | 'ready';
  errorMessage: string | null;
  resetHref: string;
  filters: AnalyticsFiltersView | null;
  summary: AnalyticsSummaryView | null;
  /** The link has hits, but none inside the selected range/version. */
  filteredEmpty: boolean;
  /** The default range is the capped window and a hit lies outside it. */
  rangeCapped: boolean;
  unitLabel: string;
  rangeLabel: string | null;
  chart: RenderedChart | null;
  markerLegend: MarkerLegendItem[];
  bucketRows: BucketTableRow[];
  caveat: string;
}

function filtersView(
  base: string,
  filters: AnalyticsFilters,
  versions: number[],
  errorField: string | null = null,
): AnalyticsFiltersView {
  return {
    action: `${base}#analytics`,
    resetHref: `${base}#analytics`,
    from: dateTimeInputValue(filters.from),
    to: dateTimeInputValue(filters.to),
    kindOptions: [
      { value: 'human', label: 'Humans', checked: filters.kind === 'human' },
      { value: 'bot', label: 'Bots', checked: filters.kind === 'bot' },
      { value: 'all', label: 'All (stacked)', checked: filters.kind === 'all' },
    ],
    versionOptions: [
      { value: '', label: 'All versions', selected: filters.version === null },
      ...versions.map((version) => ({
        value: String(version),
        label: `v${version}`,
        selected: filters.version === version,
      })),
    ],
    active: filters.active,
    errorField,
  };
}

function defaultFilters(from: string, to: string): AnalyticsFilters {
  return { from, to, kind: 'human', version: null, active: false };
}

function emptyView(base: string): AnalyticsSectionView {
  return {
    state: 'error',
    errorMessage: 'The analytics query failed. Reload the page to try again.',
    resetHref: `${base}#analytics`,
    filters: null,
    summary: null,
    filteredEmpty: false,
    rangeCapped: false,
    unitLabel: '',
    rangeLabel: null,
    chart: null,
    markerLegend: [],
    bucketRows: [],
    caveat: ANALYTICS_CAVEAT,
  };
}

/**
 * One analytics section for the link detail page: extent -> filters -> query ->
 * chart. Filter and query failures degrade to an inline error; the repoint form
 * and target history on the same page are never taken down by analytics.
 */
export function loadAnalyticsSection(input: AnalyticsSectionInput): AnalyticsSectionView {
  const base = `/links/${encodeURIComponent(input.slug)}`;
  const now = input.now ?? new Date();

  try {
    const extent = analyticsExtent(input.db, input.linkId, now);
    const versions = listTargetMarkers(input.db, input.linkId).map((marker) => marker.version);
    const parsed = parseAnalyticsFilters(input.query, { extent, versions });

    if (!parsed.ok) {
      return {
        ...emptyView(base),
        errorMessage: parsed.error.message,
        filters: filtersView(
          base,
          defaultFilters(extent.from, extent.to),
          versions,
          parsed.error.field,
        ),
      };
    }

    const filters = parsed.filters;
    const data = loadAnalytics(input.db, { linkId: input.linkId, filters });
    const chart = renderAnalyticsChart({
      kind: filters.kind,
      unit: data.unit,
      buckets: data.buckets,
      markers: data.markers,
      selectedVersion: filters.version,
      range: { from: filters.from, to: filters.to },
    });
    const summary: AnalyticsSummaryView = {
      human: data.totals.human,
      bot: data.totals.bot,
      duplicate: data.totals.duplicate,
    };
    // Only the untouched default window is described as capped; an explicit
    // range - even one re-submitted from the pre-filled form - is judged on
    // its own, so a changed kind or version alone cannot keep the note.
    const rangeCapped =
      extent.capped && filters.from === extent.from && filters.to === extent.to;
    const common = {
      resetHref: `${base}#analytics`,
      filters: filtersView(base, filters, versions),
      summary,
      rangeCapped,
      unitLabel: data.unit === 'hour' ? 'hourly' : 'daily',
      rangeLabel: `${formatTimestamp(filters.from) ?? filters.from} - ${formatTimestamp(filters.to) ?? filters.to}`,
      chart,
      markerLegend: data.markers.map((marker) => ({
        version: marker.version,
        versionLabel: `v${marker.version}`,
        timestampLabel: formatTimestamp(marker.createdAt) ?? marker.createdAt,
        selected: marker.version === filters.version,
      })),
      bucketRows: data.buckets.map((bucket) => ({
        label: formatTimestamp(bucket.start) ?? bucket.start,
        versionLabel: bucket.version === null ? '-' : `v${bucket.version}`,
        human: bucket.human,
        bot: bucket.bot,
        duplicate: bucket.duplicate,
      })),
      caveat: ANALYTICS_CAVEAT,
    };

    if (summary.human + summary.bot + summary.duplicate === 0) {
      // An empty filtered range still keeps the chart and markers; only a link
      // with no hits at all gets the empty state.
      if (linkHasHits(input.db, input.linkId)) {
        return { ...common, state: 'ready', filteredEmpty: true, errorMessage: null };
      }
      return { ...common, state: 'empty', filteredEmpty: false, errorMessage: null };
    }
    return { ...common, state: 'ready', filteredEmpty: false, errorMessage: null };
  } catch (error) {
    input.logger.error({ err: error }, 'failed to load analytics');
    return emptyView(base);
  }
}
