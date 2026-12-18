import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { dailySalt, visitorHash } from '../../src/hits/visitor-hash.js';

const secret = 'a'.repeat(64);
const ip = '203.0.113.7';
const dayStart = Date.UTC(2025, 0, 1);
const noon = dayStart + 12 * 60 * 60 * 1000;

describe('dailySalt', () => {
  it('is HMAC-SHA256(secret, UTC date)', () => {
    const expected = createHmac('sha256', secret).update('2025-01-01').digest('hex');
    expect(dailySalt(secret, noon)).toBe(expected);
  });

  it('is stable within a UTC day and rotates at midnight', () => {
    expect(dailySalt(secret, noon)).toBe(dailySalt(secret, dayStart + 60_000));
    expect(dailySalt(secret, dayStart + 24 * 60 * 60 * 1000 - 1)).not.toBe(
      dailySalt(secret, dayStart + 24 * 60 * 60 * 1000),
    );
  });

  it('changes with the secret', () => {
    expect(dailySalt(secret, noon)).not.toBe(dailySalt('b'.repeat(64), noon));
  });
});

describe('visitorHash', () => {
  it('is 16 lowercase hex characters', () => {
    expect(visitorHash(secret, ip, 'desktop', noon)).toMatch(/^[0-9a-f]{16}$/);
  });

  it('never contains the raw address', () => {
    const hash = visitorHash(secret, ip, 'desktop', noon);
    expect(hash).not.toContain(ip);
    expect(hash).not.toContain('203');
  });

  it('is stable for the same address, family, secret and UTC day', () => {
    expect(visitorHash(secret, ip, 'desktop', noon)).toBe(
      visitorHash(secret, ip, 'desktop', noon + 60_000),
    );
  });

  it('differs across UTC days, addresses and UA families', () => {
    const base = visitorHash(secret, ip, 'desktop', noon);
    expect(visitorHash(secret, ip, 'desktop', noon + 24 * 60 * 60 * 1000)).not.toBe(base);
    expect(visitorHash(secret, '198.51.100.9', 'desktop', noon)).not.toBe(base);
    expect(visitorHash(secret, ip, 'ios-phone', noon)).not.toBe(base);
  });
});
