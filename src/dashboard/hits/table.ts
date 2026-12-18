import type { Db } from '../../db/client.js';
import { countRawHits, loadRawHits, type RawHit } from '../../hits/raw.js';
import type { AnalyticsFilters } from '../analytics/filters.js';
import { analyticsExtent, linkHasHits, listTargetMarkers } from '../analytics/queries.js';
import {
  buildHitFiltersView,
  defaultHitFilters,
  hasQueryValue,
  parseHitTableFilters,
  type HitFiltersView,
} from './filters.js';

/** The table is a latest window; the export is the full log. */
export const RAW_HIT_ROW_LIMIT = 100;

const HASH_PREVIEW = 8;

export interface HitTableLogger {
  error(context: { err: unknown }, message: string): void;
}

export interface HitTableSectionInput {
  db: Db;
  linkId: number;
  slug: string;
  query: unknown;
  logger: HitTableLogger;
  now?: Date;
}

export interface HitTableRowView {
  id: number;
  timestamp: string;
  timestampLabel: string;
  method: string;
  path: string;
  status: number | null;
  statusLabel: string;
  deviceLabel: string;
  botName: string | null;
  botLabel: string;
  version: number;
  versionLabel: string;
  duplicate: boolean;
  visitorHash: string | null;
  visitorLabel: string;
}

export interface HitTableSectionView {
  state: 'error' | 'empty' | 'ready';
  /** The link has hits, but none inside the selected range/kind/version. */
  filteredEmpty: boolean;
  errorMessage: string | null;
  errorField: string | null;
  resetHref: string;
  filters: HitFiltersView | null;
  csvHref: string;
  jsonHref: string;
  exportsDisabled: boolean;
  exportsDisabledReason: string | null;
  rows: HitTableRowView[];
  total: number;
  shown: number;
  truncated: boolean;
}

/** `YYYY-MM-DD HH:MM:SS UTC` - seconds matter for a 30-second dedupe window. */
export function formatHitTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (part: number): string => String(part).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC`
  );
}

/** The stored hash is already 16 hex chars; the table shows a prefix, the export the rest. */
export function truncateVisitorHash(hash: string | null): string {
  if (!hash) return '-';
  return hash.length > HASH_PREVIEW ? `${hash.slice(0, HASH_PREVIEW)}…` : hash;
}

function toRowView(hit: RawHit): HitTableRowView {
  return {
    id: hit.id,
    timestamp: hit.ts,
    timestampLabel: formatHitTimestamp(hit.ts),
    method: hit.method,
    path: hit.path,
    status: hit.status,
    statusLabel: hit.status === null ? '-' : String(hit.status),
    deviceLabel: hit.deviceClass ?? '-',
    botName: hit.botName,
    botLabel: hit.botName ?? 'Human',
    version: hit.targetVersion,
    versionLabel: `v${hit.targetVersion}`,
    duplicate: hit.isDuplicate,
    visitorHash: hit.visitorHash,
    visitorLabel: truncateVisitorHash(hit.visitorHash),
  };
}

/**
 * The export reuses the filters the owner actually set. Default bounds are
 * omitted on purpose: the export endpoint then spans the whole log, while the
 * table keeps its chart-sized window.
 */
function exportHref(
  slug: string,
  format: 'csv' | 'json',
  filters: AnalyticsFilters,
  query: unknown,
): string {
  const params = new URLSearchParams({ kind: filters.kind });
  if (hasQueryValue(query, ['from', 'start'])) params.set('from', filters.from);
  if (hasQueryValue(query, ['to', 'end'])) params.set('to', filters.to);
  if (filters.version !== null) params.set('version', String(filters.version));
  return `/api/links/${encodeURIComponent(slug)}/hits.${format}?${params.toString()}`;
}

function errorView(
  base: string,
  message: string,
  field: string | null,
  filters: HitFiltersView | null,
): HitTableSectionView {
  return {
    state: 'error',
    filteredEmpty: false,
    errorMessage: message,
    errorField: field,
    resetHref: `${base}#raw-hits`,
    filters,
    csvHref: '#',
    jsonHref: '#',
    exportsDisabled: true,
    exportsDisabledReason: 'Fix the filters or reload the page before exporting.',
    rows: [],
    total: 0,
    shown: 0,
    truncated: false,
  };
}

/**
 * One raw-hit section for the link detail page: extent -> filters -> rows and
 * total -> export links. Failures degrade to an inline error with disabled
 * exports; the analytics, repoint form and history on the same page survive.
 */
export function loadHitTableSection(input: HitTableSectionInput): HitTableSectionView {
  const base = `/links/${encodeURIComponent(input.slug)}`;

  try {
    const extent = analyticsExtent(input.db, input.linkId, input.now ?? new Date());
    const versions = listTargetMarkers(input.db, input.linkId).map((marker) => marker.version);
    const parsed = parseHitTableFilters(input.query, { extent, versions });

    if (!parsed.ok) {
      return errorView(
        base,
        parsed.error.message,
        parsed.error.field,
        buildHitFiltersView(
          base,
          defaultHitFilters(extent.from, extent.to),
          versions,
          parsed.error.field,
        ),
      );
    }

    const filters = parsed.filters;
    const query = {
      linkId: input.linkId,
      from: filters.from,
      to: filters.to,
      version: filters.version,
      kind: filters.kind,
    };
    const rows = loadRawHits(input.db, query, RAW_HIT_ROW_LIMIT).map(toRowView);
    const total = countRawHits(input.db, query);

    return {
      state: total === 0 ? 'empty' : 'ready',
      filteredEmpty: total === 0 && linkHasHits(input.db, input.linkId),
      errorMessage: null,
      errorField: null,
      resetHref: `${base}#raw-hits`,
      filters: buildHitFiltersView(base, filters, versions),
      csvHref: exportHref(input.slug, 'csv', filters, input.query),
      jsonHref: exportHref(input.slug, 'json', filters, input.query),
      exportsDisabled: false,
      exportsDisabledReason: null,
      rows,
      total,
      shown: rows.length,
      truncated: total > rows.length,
    };
  } catch (error) {
    input.logger.error({ err: error }, 'failed to load raw hits');
    return errorView(base, 'The raw hit query failed. Reload the page to try again.', null, null);
  }
}
