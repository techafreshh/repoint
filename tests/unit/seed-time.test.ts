import { afterEach, describe, expect, it, vi } from 'vitest';
import { seedInstant } from '../helpers/seed-time.js';

describe('seedInstant', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the run anchor when the wall clock crosses UTC midnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T23:59:59Z'));
    const seeded = seedInstant(1, 15, 5);

    vi.setSystemTime(new Date('2030-01-02T00:00:01Z'));

    expect(seedInstant(1, 15, 5)).toBe(seeded);
  });
});
