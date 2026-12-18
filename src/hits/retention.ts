import type { Db } from '../db/client.js';

const DAY_MS = 24 * 60 * 60 * 1000;
export const RETENTION_INTERVAL_MS = DAY_MS;

export interface RetentionSummary {
  deleted: number;
}

export interface RetentionOptions {
  retentionDays: number;
  /** Injectable clock in epoch milliseconds. */
  now?: () => number;
  intervalMs?: number;
  onRun?: (summary: RetentionSummary) => void;
  onError?: (error: unknown) => void;
}

export interface RetentionHandle {
  stop(): void;
}

function assertRetentionDays(retentionDays: number): void {
  if (!Number.isSafeInteger(retentionDays) || retentionDays <= 0) {
    throw new Error('retentionDays must be a positive integer');
  }
}

/**
 * Deletes hits older than the retention window. Only the append-only hit log is
 * touched: links, target versions and events outlive their hits.
 *
 * Every hit writer stores ts as an ISO UTC string, so SQLite's text comparison
 * is chronological. The cutoff is strict: a hit exactly RETENTION_DAYS old is
 * kept because the window deletes rows older than it.
 */
export function deleteExpiredHits(db: Db, retentionDays: number, nowMs = Date.now()): number {
  assertRetentionDays(retentionDays);
  const cutoff = new Date(nowMs - retentionDays * DAY_MS).toISOString();
  const result = db.prepare('DELETE FROM hits WHERE ts < ?').run(cutoff);
  return result.changes;
}

/**
 * Runs retention once at boot, then every 24 hours. The delete is synchronous,
 * so runs cannot overlap; the timer is unref'd so it never keeps the process
 * alive, and stop() is final.
 */
export function startHitRetention(db: Db, options: RetentionOptions): RetentionHandle {
  const now = options.now ?? Date.now;
  let stopped = false;

  const run = (): void => {
    if (stopped) return;
    try {
      const summary = { deleted: deleteExpiredHits(db, options.retentionDays, now()) };
      if (!stopped) options.onRun?.(summary);
    } catch (error) {
      if (!stopped) options.onError?.(error);
    }
  };

  run();
  const timer = setInterval(run, options.intervalMs ?? RETENTION_INTERVAL_MS);
  timer.unref();

  return {
    stop(): void {
      stopped = true;
      clearInterval(timer);
    },
  };
}
