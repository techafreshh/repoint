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
  /** Cancels the pass; a cancelled check is never stored as a health outcome. */
  signal?: AbortSignal;
  now?: () => Date;
  intervalMs?: number;
  onRun?: (summary: RecheckSummary) => void;
  onError?: (error: unknown) => void;
}

export interface RecheckHandle {
  /** Final: aborts the in-flight pass and resolves once it can no longer write. */
  stop(): Promise<void>;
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
  const signal = options.signal ?? options.checkOptions?.signal;
  const checkOptions: CheckTargetOptions = { ...options.checkOptions, signal };
  const summary: RecheckSummary = { checked: 0, updated: 0, failed: 0 };

  for (const target of listActiveTargets(db)) {
    if (signal?.aborted) break;
    summary.checked += 1;
    try {
      const result = await check(target.targetUrl, checkOptions);
      if (signal?.aborted) break;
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
 * unref'd so it never keeps the process alive, and stop() is final: it aborts
 * the in-flight pass and resolves once that pass can no longer write.
 */
export function startHealthRecheck(db: Db, options: RecheckOptions = {}): RecheckHandle {
  const controller = new AbortController();
  const signals = [controller.signal, options.signal, options.checkOptions?.signal].filter(
    (signal): signal is AbortSignal => signal !== undefined,
  );
  const runOptions: RecheckOptions = { ...options, signal: AbortSignal.any(signals) };
  let stopped = false;
  let running = false;
  let drained: Promise<void> = Promise.resolve();

  const run = (): void => {
    if (stopped || running) return;
    running = true;
    const pass = recheckActiveTargets(db, runOptions);
    // Shutdown awaits the raw pass, never the callback chain: stop() may be
    // called from onRun, and awaiting a chain that contains the caller deadlocks.
    drained = pass.then(
      () => undefined,
      () => undefined,
    );
    void pass
      .then((summary) => {
        if (!stopped) options.onRun?.(summary);
      })
      .catch((error: unknown) => {
        if (!stopped) options.onError?.(error);
      })
      .finally(() => {
        running = false;
      });
  };

  void run();
  const timer = setInterval(() => {
    void run();
  }, options.intervalMs ?? RECHECK_INTERVAL_MS);
  timer.unref();

  return {
    async stop(): Promise<void> {
      stopped = true;
      clearInterval(timer);
      controller.abort();
      await drained;
    },
  };
}
