import { describe, expect, it } from 'vitest';
import { expiryState, isExpired, parseExpiresAt } from '../../src/links/expiry.js';

const NOW = new Date('2026-06-01T12:00:00.000Z');

describe('parseExpiresAt', () => {
  it.each([undefined, null])('treats %s as no expiry', (raw) => {
    expect(parseExpiresAt(raw, NOW)).toEqual({ ok: true, expiresAt: null });
  });

  it.each([
    ['2030-01-02T03:04:05Z', '2030-01-02T03:04:05.000Z'],
    ['2030-01-02T03:04:05.123Z', '2030-01-02T03:04:05.123Z'],
    ['2030-01-02T03:04Z', '2030-01-02T03:04:00.000Z'],
    ['2030-01-02T03:04:05+02:00', '2030-01-02T01:04:05.000Z'],
    ['2030-01-02T03:04:05-05:30', '2030-01-02T08:34:05.000Z'],
  ])('normalizes %s to UTC', (raw, expected) => {
    expect(parseExpiresAt(raw, NOW)).toEqual({ ok: true, expiresAt: expected });
  });

  it.each([
    '',
    'tomorrow',
    '2030-01-02',
    '2030-01-02T03:04:05',
    '2030-01-02 03:04:05Z',
    '2030-13-02T03:04:05Z',
    '2030-02-31T00:00:00Z',
    '2030-02-31T00:00:00+02:00',
    '2030-04-31T00:00:00Z',
    '2031-02-29T00:00:00Z',
    '2100-02-29T00:00:00Z',
    '2030-01-01T24:00:00Z',
    '2030-01-01T00:60:00Z',
    '2030-01-01T00:00:60Z',
    '2030-00-10T00:00:00Z',
    '2030-01-00T00:00:00Z',
    42,
    true,
    {},
    [],
  ])('rejects %j', (raw) => {
    expect(parseExpiresAt(raw, NOW)).toEqual({ ok: false, error: 'invalid_expiry' });
  });

  it('rejects an instant in the past', () => {
    expect(parseExpiresAt('2026-05-31T23:59:59Z', NOW)).toEqual({
      ok: false,
      error: 'invalid_expiry',
    });
  });

  it('rejects an instant equal to now', () => {
    expect(parseExpiresAt('2026-06-01T12:00:00Z', NOW)).toEqual({
      ok: false,
      error: 'invalid_expiry',
    });
  });

  it('accepts one millisecond in the future', () => {
    expect(parseExpiresAt('2026-06-01T12:00:00.001Z', NOW)).toEqual({
      ok: true,
      expiresAt: '2026-06-01T12:00:00.001Z',
    });
  });

  it('accepts a real leap day', () => {
    expect(parseExpiresAt('2032-02-29T00:00:00Z', NOW)).toEqual({
      ok: true,
      expiresAt: '2032-02-29T00:00:00.000Z',
    });
  });
});

describe('expiryState', () => {
  it.each([null, undefined])('reports none for %s', (value) => {
    expect(expiryState(value, NOW)).toBe('none');
  });

  it('reports scheduled for an instant in the future', () => {
    expect(expiryState('2026-06-01T12:00:00.001Z', NOW)).toBe('scheduled');
  });

  it('reports expired for an instant in the past or exactly now', () => {
    expect(expiryState('2026-06-01T11:59:59.999Z', NOW)).toBe('expired');
    expect(expiryState('2026-06-01T12:00:00.000Z', NOW)).toBe('expired');
  });

  it.each(['not-a-date', '', '2026-13-01T00:00:00Z'])(
    'fails closed on the unreadable stored value %j',
    (value) => {
      expect(expiryState(value, NOW)).toBe('expired');
    },
  );
});

describe('isExpired', () => {
  it('is false for no expiry and a scheduled one, true for a past one', () => {
    expect(isExpired(null, NOW)).toBe(false);
    expect(isExpired(undefined, NOW)).toBe(false);
    expect(isExpired('2026-07-01T00:00:00Z', NOW)).toBe(false);
    expect(isExpired('2026-05-01T00:00:00Z', NOW)).toBe(true);
  });
});
