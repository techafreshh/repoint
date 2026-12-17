import { describe, expect, it } from 'vitest';
import { MAX_TARGET_LENGTH, parseExpiresAt, validateTarget } from '../../src/links/validation.js';

const URL_PREFIX = 'https://example.com/';

function targetOfLength(length: number): string {
  return URL_PREFIX + 'a'.repeat(length - URL_PREFIX.length);
}

describe('validateTarget', () => {
  it.each(['https://example.com', 'http://example.com/path?q=1', 'https://example.com/a#b'])(
    'accepts %s',
    (raw) => {
      expect(validateTarget(raw)).toEqual({ ok: true, url: new URL(raw).href });
    },
  );

  it.each([
    '',
    '   ',
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'ftp://example.com',
    '/relative/path',
    'example.com',
    'https://',
    'mailto:someone@example.com',
  ])('rejects %j', (raw) => {
    expect(validateTarget(raw)).toEqual({ ok: false, error: 'invalid_target' });
  });

  it('rejects control characters anywhere in the value', () => {
    expect(validateTarget('https://example.com/\u0000path')).toEqual({
      ok: false,
      error: 'invalid_target',
    });
    expect(validateTarget('https://example.com/\npath')).toEqual({
      ok: false,
      error: 'invalid_target',
    });
  });

  it('accepts exactly 2048 characters and rejects 2049', () => {
    expect(validateTarget(targetOfLength(MAX_TARGET_LENGTH)).ok).toBe(true);
    expect(validateTarget(targetOfLength(MAX_TARGET_LENGTH + 1))).toEqual({
      ok: false,
      error: 'invalid_target',
    });
  });

  it('trims surrounding whitespace before judging length and scheme', () => {
    expect(validateTarget('  https://example.com/a  ')).toEqual({
      ok: true,
      url: 'https://example.com/a',
    });
  });

  it('serializes non-ASCII paths and IDNA hosts', () => {
    expect(validateTarget('https://example.com/😀')).toEqual({
      ok: true,
      url: 'https://example.com/%F0%9F%98%80',
    });
  });
});

describe('parseExpiresAt', () => {
  it.each([undefined, null])('treats %s as no expiry', (raw) => {
    expect(parseExpiresAt(raw)).toEqual({ ok: true, expiresAt: null });
  });

  it.each([
    ['2030-01-02T03:04:05Z', '2030-01-02T03:04:05.000Z'],
    ['2030-01-02T03:04:05.123Z', '2030-01-02T03:04:05.123Z'],
    ['2030-01-02T03:04Z', '2030-01-02T03:04:00.000Z'],
    ['2030-01-02T03:04:05+02:00', '2030-01-02T01:04:05.000Z'],
    ['2030-01-02T03:04:05-05:30', '2030-01-02T08:34:05.000Z'],
  ])('normalizes %s to UTC', (raw, expected) => {
    expect(parseExpiresAt(raw)).toEqual({ ok: true, expiresAt: expected });
  });

  it.each([
    '',
    'tomorrow',
    '2030-01-02',
    '2030-01-02T03:04:05',
    '2030-01-02 03:04:05Z',
    '2030-13-02T03:04:05Z',
    42,
    true,
    {},
    [],
  ])('rejects %j', (raw) => {
    expect(parseExpiresAt(raw)).toEqual({ ok: false, error: 'invalid_expires_at' });
  });
});
