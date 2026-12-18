import type { Db } from '../db/client.js';

/** A prior hit at most this many ms earlier marks the new hit as a duplicate. */
export const DEDUPE_WINDOW_MS = 30_000;

export interface Dedupe {
  /** True when a raw hit for this link and visitor exists in [ts - 30 s, ts]. */
  isDuplicate(linkId: number, visitorHash: string, ts: number): boolean;
}

/**
 * Read-only view of the append-only hit log. Duplicates are marked on insert
 * and never deleted or updated away, so the window is always computed from
 * the raw rows. Every row stores the same ISO format, which makes the text
 * range comparison on ts chronological.
 */
export function createDedupe(db: Db): Dedupe {
  const prior = db.prepare(
    `SELECT 1 FROM hits
      WHERE link_id = ? AND visitor_hash = ? AND ts >= ? AND ts <= ?
      LIMIT 1`,
  );
  return {
    isDuplicate(linkId, visitorHash, ts) {
      const at = new Date(ts).toISOString();
      const since = new Date(ts - DEDUPE_WINDOW_MS).toISOString();
      return prior.get(linkId, visitorHash, since, at) !== undefined;
    },
  };
}
