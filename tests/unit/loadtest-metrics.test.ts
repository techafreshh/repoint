import { describe, expect, it } from 'vitest';
import { exitCodeFor, percentile, summarize } from '../../scripts/loadtest/metrics.js';

describe('percentile', () => {
  it('uses nearest rank on an unsorted sample', () => {
    const sample = Array.from({ length: 100 }, (_, index) => 100 - index);
    expect(percentile(sample, 50)).toBe(50);
    expect(percentile(sample, 95)).toBe(95);
    expect(percentile(sample, 99)).toBe(99);
    expect(percentile(sample, 100)).toBe(100);
  });

  it('returns the only value for a single sample', () => {
    expect(percentile([12.345], 50)).toBe(12.35);
    expect(percentile([12.345], 95)).toBe(12.35);
  });

  it('returns 0 for an empty sample', () => {
    expect(percentile([], 95)).toBe(0);
  });

  it('rounds to two decimals', () => {
    expect(percentile([10.123, 20.456], 50)).toBe(10.12);
    expect(percentile([10.123, 20.456], 100)).toBe(20.46);
  });

  it('rejects a percentile outside (0, 100]', () => {
    expect(() => percentile([1], 0)).toThrow(RangeError);
    expect(() => percentile([1], 101)).toThrow(RangeError);
  });
});

describe('summarize', () => {
  it('reports requests, errors and every latency statistic', () => {
    expect(summarize([1, 2, 3, 4], 2)).toEqual({
      requests: 4,
      errors: 2,
      p50: 2,
      p95: 4,
      p99: 4,
      min: 1,
      max: 4,
      mean: 2.5,
    });
  });

  it('is all zeros for an empty sample', () => {
    expect(summarize([], 3)).toEqual({
      requests: 0,
      errors: 3,
      p50: 0,
      p95: 0,
      p99: 0,
      min: 0,
      max: 0,
      mean: 0,
    });
  });
});

describe('exitCodeFor', () => {
  it('passes only a clean run below the budget', () => {
    expect(exitCodeFor({ errors: 0, p95: 0 })).toBe(0);
    expect(exitCodeFor({ errors: 0, p95: 49.99 })).toBe(0);
  });

  it('fails at or above the p95 budget', () => {
    expect(exitCodeFor({ errors: 0, p95: 50 })).toBe(1);
    expect(exitCodeFor({ errors: 0, p95: 60 })).toBe(1);
  });

  it('fails a run with failed requests even when p95 is under the budget', () => {
    expect(exitCodeFor({ errors: 1, p95: 5.99 })).toBe(1);
    expect(exitCodeFor({ errors: 6000, p95: 5.99 })).toBe(1);
  });
});
