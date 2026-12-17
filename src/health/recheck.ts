import type { Db } from '../db/client.js';
import { checkTarget } from './checker.js';
import { storeHealthResult } from './store.js';
import type { CheckTargetOptions, HealthResult } from './types.js';

export const RECHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

export interface ActiveTarget {
  id: number;
  targetUrl: string;
}

export interface RecheckSummary {
  checked: number;
  updated: number;
  failed: number;
}

export type CheckFn = (url: string, options?: CheckTargetOptions) => Promise<HealthResult>;

export interface RecheckOptions {
  check?: CheckFn;
  checkOptions?: CheckTargetOptions;
  now?: () => Date;
  intervalMs?: number;
  onRun?: (summary: RecheckSummary) => void;
  onError?: (error: unknown) => void;
}

export interface RecheckHandle {
  stop(): void;
}

export function listActiveTargets(db: Db): ActiveTarget[] {
  return db
    .prepare(
      `SELECT t.id, t.target_url AS targetUrl
       FROM link_targets t
       JOIN links l ON l.active_target_id = t.id
       WHERE l.deleted_at IS NULL
       ORDER BY t.id`,
    )
    .all() as ActiveTarget[];
}

/**
 * One pass over every active target. Sequential on purpose: v1 has few links
 * and one hung target must not open an unbounded number of sockets.
 */
export async function recheckActiveTargets(
  db: Db,
  options: RecheckOptions = {},
): Promise<RecheckSummary> {
  const check = options.check ?? checkTarget;
  const now = options.now ?? (() => new Date());
  const summary: RecheckSummary = { checked: 0, updated: 0, failed: 0 };

  for (const target of listActiveTargets(db)) {
    summary.checked += 1;
    try {
      const result = await check(target.targetUrl, options.checkOptions);
      if (storeHealthResult(db, target.id, result, now().toISOString())) summary.updated += 1;
    } catch {
      // One bad target must not abort the pass; the next run retries it.
      summary.failed += 1;
    }
  }

  return summary;
}

/**
 * Boot run plus a 24-hour interval. Overlapping runs are skipped, the timer is
 * unref'd so it never keeps the process alive, and stop() is final.
 */
export function startHealthRecheck(db: Db, options: RecheckOptions = {}): RecheckHandle {
  let stopped = false;
  let running = false;

  const run = async (): Promise<void> => {
    if (stopped || running) return;
    running = true;
    try {
      const summary = await recheckActiveTargets(db, options);
      if (!stopped) options.onRun?.(summary);
    } catch (error) {
      if (!stopped) options.onError?.(error);
    } finally {
      running = false;
    }
  };

  void run();
  const timer = setInterval(() => {
    void run();
  }, options.intervalMs ?? RECHECK_INTERVAL_MS);
  timer.unref();

  return {
    stop() {
      stopped = true;
      clearInterval(timer);
    },
  };
}
