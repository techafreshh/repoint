import type { Db } from '../db/client.js';

const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_PRUNE_INTERVAL_MS = DAY_MS;

export interface SessionPruneSummary {
  deleted: number;
}

export interface SessionPruneOptions {
  /** Injectable clock in epoch milliseconds. */
  now?: () => number;
  intervalMs?: number;
  onRun?: (summary: SessionPruneSummary) => void;
  onError?: (error: unknown) => void;
}

export interface SessionPruneHandle {
  stop(): void;
}

/**
 * Deletes sessions whose expiry has passed. resolveSession only accepts
 * expires_at > now, so a row exactly at the cutoff is already dead and the
 * comparison is inclusive (unlike hit retention, which keeps the boundary row).
 *
 * expires_at is an ISO UTC string, so SQLite's text comparison is chronological.
 */
export function deleteExpiredSessions(db: Db, nowMs = Date.now()): number {
  const result = db
    .prepare('DELETE FROM sessions WHERE expires_at <= ?')
    .run(new Date(nowMs).toISOString());
  return result.changes;
}

/**
 * Runs the sweep once at boot, then every 24 hours. The delete is synchronous,
 * so runs cannot overlap; the timer is unref'd so it never keeps the process
 * alive, and stop() is final.
 */
export function startSessionPruning(
  db: Db,
  options: SessionPruneOptions = {},
): SessionPruneHandle {
  const now = options.now ?? Date.now;
  let stopped = false;

  const run = (): void => {
    if (stopped) return;
    try {
      const summary = { deleted: deleteExpiredSessions(db, now()) };
      if (!stopped) options.onRun?.(summary);
    } catch (error) {
      if (!stopped) options.onError?.(error);
    }
  };

  run();
  const timer = setInterval(run, options.intervalMs ?? SESSION_PRUNE_INTERVAL_MS);
  timer.unref();

  return {
    stop(): void {
      stopped = true;
      clearInterval(timer);
    },
  };
}
