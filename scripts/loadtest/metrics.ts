/** The PRD redirect budget: p95 must stay under this many milliseconds. */
export const P95_BUDGET_MS = 50;

export interface LoadSummary {
  requests: number;
  errors: number;
  p50: number;
  p95: number;
  p99: number;
  min: number;
  max: number;
  mean: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Nearest-rank percentile over an unsorted sample. An empty sample is 0 so the
 * evidence always carries a numeric p95.
 */
export function percentile(values: readonly number[], p: number): number {
  if (!(p > 0 && p <= 100)) throw new RangeError(`percentile must be in (0, 100], got ${p}`);
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return round2(sorted[rank - 1]!);
}

export function summarize(values: readonly number[], errors: number): LoadSummary {
  const sorted = [...values].sort((a, b) => a - b);
  const total = values.reduce((sum, value) => sum + value, 0);
  return {
    requests: values.length,
    errors,
    p50: percentile(values, 50),
    p95: percentile(values, 95),
    p99: percentile(values, 99),
    min: sorted.length === 0 ? 0 : round2(sorted[0]!),
    max: sorted.length === 0 ? 0 : round2(sorted[sorted.length - 1]!),
    mean: values.length === 0 ? 0 : round2(total / values.length),
  };
}

/**
 * The exit contract: 0 only for a clean run inside the p95 budget. Any failed
 * request exits 1 even when fast failures keep p95 low - an unreachable stack
 * must not read as success.
 */
export function exitCodeFor(summary: Pick<LoadSummary, 'errors' | 'p95'>): 0 | 1 {
  return summary.errors > 0 || summary.p95 >= P95_BUDGET_MS ? 1 : 0;
}
