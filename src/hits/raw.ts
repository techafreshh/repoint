import type { Db } from '../db/client.js';
import { BOT_HIT_SQL, HUMAN_HIT_SQL } from './metrics.js';

export type RawHitKind = 'human' | 'bot' | 'all';

/** The table is a latest window; the export is the full log. */
export const RAW_HIT_ROW_LIMIT = 100;

export interface HitRangeFilter {
  linkId: number;
  from: string;
  to: string;
  version: number | null;
}

export interface RawHitQuery extends HitRangeFilter {
  kind: RawHitKind;
}

/** One row of the append-only log, joined to the target version that answered. */
export interface RawHit {
  id: number;
  ts: string;
  method: string;
  path: string;
  status: number | null;
  userAgent: string | null;
  referer: string | null;
  deviceClass: string | null;
  botName: string | null;
  targetVersion: number;
  visitorHash: string | null;
  isDuplicate: boolean;
}

interface RawHitRow extends Omit<RawHit, 'isDuplicate'> {
  isDuplicate: number;
}

export interface SqlWhere {
  clause: string;
  params: (string | number)[];
}

/**
 * The one range/version predicate over `hits`. Every reader - analytics
 * buckets, the raw table and both exports - narrows the log through it, so a
 * new bound or version rule can never drift between screens.
 */
export function hitRangeWhere(filter: HitRangeFilter): SqlWhere {
  const clauses = ['hits.link_id = ?', 'hits.ts >= ?', 'hits.ts <= ?'];
  const params: (string | number)[] = [filter.linkId, filter.from, filter.to];
  if (filter.version !== null) {
    clauses.push('hits.target_id IN (SELECT id FROM link_targets WHERE link_id = ? AND version = ?)');
    params.push(filter.linkId, filter.version);
  }
  return { clause: clauses.join(' AND '), params };
}

/** The canonical metrics.ts predicate for one kind; `all` adds no clause. */
export function hitKindWhere(kind: RawHitKind): string | null {
  if (kind === 'human') return HUMAN_HIT_SQL;
  if (kind === 'bot') return BOT_HIT_SQL;
  return null;
}

function rawHitWhere(query: RawHitQuery): SqlWhere {
  const range = hitRangeWhere(query);
  const kind = hitKindWhere(query.kind);
  return kind === null
    ? range
    : { clause: `(${range.clause}) AND ${kind}`, params: range.params };
}

const RAW_HIT_COLUMNS = `hits.id, hits.ts, hits.method, hits.path, hits.status,
  hits.user_agent AS userAgent, hits.referer,
  hits.device_class AS deviceClass, hits.bot_name AS botName,
  t.version AS targetVersion, hits.visitor_hash AS visitorHash,
  hits.is_duplicate AS isDuplicate`;

/**
 * Newest first, so the table's latest window and the export share one order.
 * `limit` is omitted by the export, which must carry every row.
 */
export function loadRawHits(db: Db, query: RawHitQuery, limit?: number): RawHit[] {
  const where = rawHitWhere(query);
  const rows = db
    .prepare(
      `SELECT ${RAW_HIT_COLUMNS}
       FROM hits JOIN link_targets t ON t.id = hits.target_id
       WHERE ${where.clause}
       ORDER BY hits.ts DESC, hits.id DESC
       ${limit === undefined ? '' : 'LIMIT ?'}`,
    )
    .all(...where.params, ...(limit === undefined ? [] : [limit])) as RawHitRow[];
  return rows.map((row) => ({ ...row, isDuplicate: row.isDuplicate === 1 }));
}

/**
 * The total behind the table's "showing N of M" line: it applies the same
 * range, kind and version filters as `loadRawHits`, only without the row
 * limit. It is the size of the filtered log, not of every hit.
 */
export function countRawHits(db: Db, query: RawHitQuery): number {
  const where = rawHitWhere(query);
  const row = db
    .prepare(`SELECT COUNT(*) AS count FROM hits WHERE ${where.clause}`)
    .get(...where.params) as { count: number };
  return row.count;
}

export interface HitExtent {
  from: string;
  to: string;
}

/**
 * The full span of the log, for callers that must not silently drop old rows.
 * Unlike the chart extent it applies no MAX_RANGE_DAYS clamp - an export of
 * every hit stays every hit however old the link is.
 */
export function hitExtent(db: Db, linkId: number, now: Date = new Date()): HitExtent {
  const row = db
    .prepare('SELECT MIN(ts) AS first, MAX(ts) AS last FROM hits WHERE link_id = ?')
    .get(linkId) as { first: string | null; last: string | null };
  const nowMs = now.getTime();
  const first = row.first === null ? nowMs : Math.min(Date.parse(row.first), nowMs);
  const last = row.last === null ? nowMs : Math.max(Date.parse(row.last), nowMs);
  return { from: new Date(first).toISOString(), to: new Date(last).toISOString() };
}
