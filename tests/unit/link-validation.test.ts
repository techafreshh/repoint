import { describe, expect, it } from 'vitest';
import { MAX_TARGET_LENGTH, validateTarget } from '../../src/links/validation.js';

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

