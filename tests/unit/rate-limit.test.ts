import { describe, expect, it } from 'vitest';
import {
  AUTH_ATTEMPT_LIMIT,
  AUTH_ATTEMPT_WINDOW_MS,
  CREATE_LINK_WINDOW_MS,
  createRateLimits,
  dailySalt,
  formatRetryWindow,
  rateLimitKey,
  SESSION_MUTATION_LIMIT,
  SESSION_MUTATION_WINDOW_MS,
} from '../../src/security/rate-limit.js';

const secret = 'a'.repeat(64);
const ip = '203.0.113.7';
const dayStart = Date.UTC(2025, 0, 15);
const noon = dayStart + 12 * 60 * 60 * 1000;

describe('rateLimitKey', () => {
  it('is 16 lowercase hex characters', () => {
    expect(rateLimitKey(ip, secret, noon)).toMatch(/^[0-9a-f]{16}$/);
  });

  it('never contains the raw address', () => {
    const key = rateLimitKey(ip, secret, noon);
    expect(key).not.toContain(ip);
    expect(key).not.toContain('203');
  });

  it('is stable within a UTC day and secret', () => {
    expect(rateLimitKey(ip, secret, noon)).toBe(rateLimitKey(ip, secret, noon + 60_000));
  });

  it('rotates at UTC midnight', () => {
    expect(rateLimitKey(ip, secret, dayStart + 1)).not.toBe(rateLimitKey(ip, secret, dayStart - 1));
    expect(dailySalt(secret, dayStart + 1)).not.toBe(dailySalt(secret, dayStart - 1));
  });

  it('changes with the secret and with the address', () => {
    expect(rateLimitKey(ip, secret, noon)).not.toBe(rateLimitKey(ip, 'b'.repeat(64), noon));
    expect(rateLimitKey(ip, secret, noon)).not.toBe(rateLimitKey('198.51.100.9', secret, noon));
  });
});

describe('formatRetryWindow', () => {
  it('uses seconds below one minute', () => {
    expect(formatRetryWindow(1)).toBe('1 second');
    expect(formatRetryWindow(59)).toBe('59 seconds');
  });

  it('rounds up to whole minutes from one minute on', () => {
    expect(formatRetryWindow(60)).toBe('about 1 minute');
    expect(formatRetryWindow(61)).toBe('about 2 minutes');
    expect(formatRetryWindow(900)).toBe('about 15 minutes');
  });
});

describe('createRateLimits', () => {
  function clock(start = noon) {
    let now = start;
    return {
      now: () => now,
      advance: (ms: number) => {
        now += ms;
      },
    };
  }

  it('allows the limit and rejects the next create for one account', () => {
    const time = clock();
    const limits = createRateLimits({ secret, createLimit: 2, now: time.now });

    expect(limits.createLink(1).allowed).toBe(true);
    expect(limits.createLink(1).allowed).toBe(true);
    const denied = limits.createLink(1);
    expect(denied.allowed).toBe(false);
    expect(denied.limit).toBe(2);
    expect(denied.remaining).toBe(0);
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('keeps accounts isolated', () => {
    const time = clock();
    const limits = createRateLimits({ secret, createLimit: 1, now: time.now });

    expect(limits.createLink(1).allowed).toBe(true);
    expect(limits.createLink(1).allowed).toBe(false);
    expect(limits.createLink(2).allowed).toBe(true);
  });

  it('resets after the create window', () => {
    const time = clock();
    const limits = createRateLimits({ secret, createLimit: 1, now: time.now });

    expect(limits.createLink(1).allowed).toBe(true);
    expect(limits.createLink(1).allowed).toBe(false);
    time.advance(CREATE_LINK_WINDOW_MS);
    expect(limits.createLink(1).allowed).toBe(true);
  });

  it('limits auth attempts per address and isolates other addresses', () => {
    const time = clock();
    const limits = createRateLimits({ secret, createLimit: 10, authLimit: 2, now: time.now });

    expect(limits.authAttempt(ip).allowed).toBe(true);
    expect(limits.authAttempt(ip).allowed).toBe(true);
    const denied = limits.authAttempt(ip);
    expect(denied.allowed).toBe(false);
    expect(denied.retryAfterSeconds).toBe(Math.ceil(AUTH_ATTEMPT_WINDOW_MS / 1000));

    expect(limits.authAttempt('198.51.100.9').allowed).toBe(true);
    time.advance(AUTH_ATTEMPT_WINDOW_MS);
    expect(limits.authAttempt(ip).allowed).toBe(true);
  });

  it('uses the default auth policy constants', () => {
    const limits = createRateLimits({ secret, createLimit: 10 });
    for (let attempt = 1; attempt <= AUTH_ATTEMPT_LIMIT; attempt += 1) {
      expect(limits.authAttempt(ip).allowed).toBe(true);
    }
    expect(limits.authAttempt(ip).allowed).toBe(false);
  });

  it('limits session mutations per address and per account with independent buckets', () => {
    const time = clock();
    const limits = createRateLimits({ secret, createLimit: 10, sessionMutationLimit: 2, now: time.now });

    expect(limits.sessionMutationByAddress(ip).allowed).toBe(true);
    expect(limits.sessionMutationByAddress(ip).allowed).toBe(true);
    const denied = limits.sessionMutationByAddress(ip);
    expect(denied.allowed).toBe(false);
    expect(denied.retryAfterSeconds).toBe(Math.ceil(SESSION_MUTATION_WINDOW_MS / 1000));

    expect(limits.sessionMutationByAddress('198.51.100.9').allowed).toBe(true);

    expect(limits.sessionMutationByAccount(1).allowed).toBe(true);
    expect(limits.sessionMutationByAccount(1).allowed).toBe(true);
    expect(limits.sessionMutationByAccount(1).allowed).toBe(false);
    expect(limits.sessionMutationByAccount(2).allowed).toBe(true);

    time.advance(SESSION_MUTATION_WINDOW_MS);
    expect(limits.sessionMutationByAddress(ip).allowed).toBe(true);
    expect(limits.sessionMutationByAccount(1).allowed).toBe(true);
  });

  it('uses the default session mutation policy constants', () => {
    const limits = createRateLimits({ secret, createLimit: 10 });
    for (let attempt = 1; attempt <= SESSION_MUTATION_LIMIT; attempt += 1) {
      expect(limits.sessionMutationByAccount(1).allowed).toBe(true);
    }
    expect(limits.sessionMutationByAccount(1).allowed).toBe(false);
  });

  it('bounds memory by evicting the oldest bucket once the cap is reached', () => {
    const time = clock();
    const limits = createRateLimits({ secret, createLimit: 1, maxBuckets: 2, now: time.now });

    expect(limits.createLink(1).allowed).toBe(true);
    expect(limits.createLink(2).allowed).toBe(true);
    expect(limits.createLink(3).allowed).toBe(true);
    // Account 1 was evicted, so its next request starts a fresh window.
    expect(limits.createLink(1).allowed).toBe(true);
  });
});
