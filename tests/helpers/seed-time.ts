const DAY_MS = 86_400_000;

/** Captured once at module load: every seeded timestamp in the run shares this day. */
const RUN_NOW = new Date();
const RUN_MIDNIGHT = Date.UTC(
  RUN_NOW.getUTCFullYear(),
  RUN_NOW.getUTCMonth(),
  RUN_NOW.getUTCDate(),
);

/**
 * A UTC instant `days` before the run's UTC midnight at `hour:minute`.
 * The midnight is read once, so a suite that crosses UTC midnight still
 * seeds every timestamp on the day its module-level constants were
 * derived from.
 */
export function seedInstant(days: number, hour: number, minute = 0): string {
  const offset = RUN_MIDNIGHT - days * DAY_MS + hour * 3_600_000 + minute * 60_000;
  return new Date(offset).toISOString();
}
