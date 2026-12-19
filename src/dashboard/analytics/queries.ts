import type { Db } from '../../db/client.js';
import { BOT_HIT_SQL, DUPLICATE_HIT_SQL, HUMAN_HIT_SQL } from '../../hits/metrics.js';
import { hitRangeWhere } from '../../hits/raw.js';
import { MAX_RANGE_DAYS, type AnalyticsFilters } from './filters.js';

export interface TargetMarker {
  version: number;
  targetUrl: string;
  createdAt: string;
}

export interface AnalyticsBucket {
  /** ISO instant at the start of the bucket. */
  start: string;
  human: number;
  bot: number;
  duplicate: number;
  /** Target version live at the bucket start; null before the first version. */
  version: number | null;
}

export interface AnalyticsTotals {
  human: number;
  bot: number;
  duplicate: number;
}

export type BucketUnit = 'hour' | 'day';

export interface AnalyticsData {
  unit: BucketUnit;
  buckets: AnalyticsBucket[];
  totals: AnalyticsTotals;
  markers: TargetMarker[];
}

export interface LoadAnalyticsInput {
  linkId: number;
  filters: AnalyticsFilters;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** A range this short reads better per hour; longer ranges group by day. */
export const HOUR_BUCKET_MAX_MS = 48 * HOUR_MS;
/** MAX_RANGE_DAYS plus the partial buckets on both ends. */
const MAX_BUCKETS = 400;

interface ExtentRow {
  first: string | null;
  last: string | null;
}

interface BucketRow {
  bucket: string;
  human: number;
  bot: number;
  duplicate: number;
}

function toMs(values: (string | null)[]): number[] {
  return values
    .filter((value): value is string => value !== null)
    .map((value) => Date.parse(value))
    .filter((value) => !Number.isNaN(value));
}

/**
 * Default chart range: every target creation and hit, through now, clamped to
 * at least one hour so a brand-new link still has a drawable axis - and to the
 * filter range cap, because targets are never pruned and an old link would
 * otherwise default to a range its own filter validation rejects.
 *
 * The clamp leaves one day of headroom for hand-typed date-only bounds: `to`
 * then expands to the end of its UTC day. The form itself pre-fills exact
 * instants, so re-applying it unchanged stays inside the extent.
 *
 * `capped` means a hit lies before the returned `from` - the window hides part
 * of the hit log. It is not "the link is old": targets are never pruned, so an
 * old link whose hits are all recent is not capped.
 */
export function analyticsExtent(
  db: Db,
  linkId: number,
  now: Date = new Date(),
): { from: string; to: string; capped: boolean } {
  const hits = db
    .prepare('SELECT MIN(ts) AS first, MAX(ts) AS last FROM hits WHERE link_id = ?')
    .get(linkId) as ExtentRow;
  const targets = db
    .prepare('SELECT MIN(created_at) AS first, MAX(created_at) AS last FROM link_targets WHERE link_id = ?')
    .get(linkId) as ExtentRow;
  const times = toMs([hits.first, hits.last, targets.first, targets.last]);
  const nowMs = now.getTime();
  const first = Math.min(nowMs, ...times);
  const last = Math.max(nowMs, ...times);
  const windowStart = Math.max(first, last - (MAX_RANGE_DAYS - 1) * DAY_MS);
  return {
    from: new Date(Math.min(windowStart, last - HOUR_MS)).toISOString(),
    to: new Date(last).toISOString(),
    capped: hits.first !== null && Date.parse(hits.first) < windowStart,
  };
}

/** Whether the link has any raw hit at all, independent of the active filters. */
export function linkHasHits(db: Db, linkId: number): boolean {
  return db.prepare('SELECT 1 FROM hits WHERE link_id = ? LIMIT 1').get(linkId) !== undefined;
}

/** Every immutable version of the link, oldest first - one marker per swap. */
export function listTargetMarkers(db: Db, linkId: number): TargetMarker[] {
  return db
    .prepare(
      `SELECT version, target_url AS targetUrl, created_at AS createdAt
       FROM link_targets WHERE link_id = ? ORDER BY version ASC`,
    )
    .all(linkId) as TargetMarker[];
}

function bucketStart(iso: string, unit: BucketUnit): string {
  return unit === 'hour' ? `${iso.slice(0, 13)}:00:00.000Z` : `${iso.slice(0, 10)}T00:00:00.000Z`;
}

/** Exclusive end of the bucket that starts at `start` - the one bucket-length owner. */
export function bucketEnd(start: string, unit: BucketUnit): string {
  return new Date(Date.parse(start) + (unit === 'hour' ? HOUR_MS : DAY_MS)).toISOString();
}

function versionAt(markers: TargetMarker[], instant: string): number | null {
  const at = Date.parse(instant);
  let version: number | null = null;
  for (const marker of markers) {
    if (Date.parse(marker.createdAt) <= at) version = marker.version;
  }
  return version;
}

/**
 * Reads the raw hit log for one link into a gap-filled time series. The
 * summary is the sum of the same buckets the chart draws (never a separate
 * COUNT), so the cards and the chart cannot disagree.
 */
export function loadAnalytics(db: Db, input: LoadAnalyticsInput): AnalyticsData {
  const { filters } = input;
  const span = Date.parse(filters.to) - Date.parse(filters.from);
  const unit: BucketUnit = span <= HOUR_BUCKET_MAX_MS ? 'hour' : 'day';
  const bucketLength = unit === 'hour' ? 13 : 10;

  const where = hitRangeWhere({
    linkId: input.linkId,
    from: filters.from,
    to: filters.to,
    version: filters.version,
  });

  const rows = db
    .prepare(
      `SELECT substr(ts, 1, ${bucketLength}) AS bucket,
              SUM(CASE WHEN ${HUMAN_HIT_SQL} THEN 1 ELSE 0 END) AS human,
              SUM(CASE WHEN ${BOT_HIT_SQL} THEN 1 ELSE 0 END) AS bot,
              SUM(CASE WHEN ${DUPLICATE_HIT_SQL} THEN 1 ELSE 0 END) AS duplicate
       FROM hits
       WHERE ${where.clause}
       GROUP BY bucket
       ORDER BY bucket ASC`,
    )
    .all(...where.params) as BucketRow[];

  const byBucket = new Map(rows.map((row) => [row.bucket, row]));
  const markers = listTargetMarkers(db, input.linkId);
  const buckets: AnalyticsBucket[] = [];
  const totals: AnalyticsTotals = { human: 0, bot: 0, duplicate: 0 };

  for (let start = bucketStart(filters.from, unit); start <= filters.to; start = bucketEnd(start, unit)) {
    const key = unit === 'hour' ? start.slice(0, 13) : start.slice(0, 10);
    const row = byBucket.get(key);
    const bucket: AnalyticsBucket = {
      start,
      human: row?.human ?? 0,
      bot: row?.bot ?? 0,
      duplicate: row?.duplicate ?? 0,
      version: versionAt(markers, start),
    };
    totals.human += bucket.human;
    totals.bot += bucket.bot;
    totals.duplicate += bucket.duplicate;
    buckets.push(bucket);
    if (buckets.length >= MAX_BUCKETS) break;
  }

  const fromMs = Date.parse(filters.from);
  const toMs = Date.parse(filters.to);
  return {
    unit,
    buckets,
    totals,
    markers: markers.filter((marker) => {
      const at = Date.parse(marker.createdAt);
      return at >= fromMs && at <= toMs;
    }),
  };
}
