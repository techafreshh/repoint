import { describe, expect, it } from 'vitest';
import {
  GENERATED_SLUG_LENGTH,
  generateSlug,
  normalizeSlug,
  parseSlug,
  RESERVED_SLUGS,
} from '../../src/links/slug.js';

const ISSUE_RESERVED = [
  'healthz',
  'auth',
  'api',
  'dashboard',
  'admin',
  'static',
  'favicon',
  'manage',
  'login',
  'logout',
  'links',
  'dev-login',
] as const;

describe('slug grammar', () => {
  it.each([
    ['abc', true],
    ['a'.repeat(40), true],
    ['acme-demo', true],
    ['a-b', true],
    ['a--b', true],
    ['123', true],
    ['ab', false],
    ['a'.repeat(41), false],
    ['-abc', false],
    ['abc-', false],
    ['-abc-', false],
    ['ab_c', false],
    ['ab c', false],
    ['ab.c', false],
    ['äbc', false],
    ['abc\n', false],
    ['', false],
  ])('%j is %s', (raw, valid) => {
    expect(parseSlug(raw).ok).toBe(valid);
  });

  it('rejects invalid input with the invalid_slug code', () => {
    expect(parseSlug('ab')).toEqual({ ok: false, error: 'invalid_slug' });
    expect(parseSlug('-abc')).toEqual({ ok: false, error: 'invalid_slug' });
  });
});

describe('slug normalization', () => {
  it('lowercases but does not trim', () => {
    expect(normalizeSlug('ACME-Demo')).toBe('acme-demo');
    expect(normalizeSlug(' acme ')).toBe(' acme ');
    expect(parseSlug(' acme ').ok).toBe(false);
  });

  it('accepts uppercase input and returns the lowercase slug', () => {
    expect(parseSlug('ACME-DEMO')).toEqual({ ok: true, slug: 'acme-demo' });
  });
});

describe('reserved slugs', () => {
  it.each(ISSUE_RESERVED)('rejects %s in any case', (name) => {
    expect(RESERVED_SLUGS.has(name)).toBe(true);
    expect(parseSlug(name)).toEqual({ ok: false, error: 'reserved_slug' });
    expect(parseSlug(name.toUpperCase())).toEqual({ ok: false, error: 'reserved_slug' });
    const mixed = name
      .split('')
      .map((char, index) => (index % 2 === 0 ? char.toUpperCase() : char))
      .join('');
    expect(parseSlug(mixed)).toEqual({ ok: false, error: 'reserved_slug' });
  });
});

describe('generateSlug', () => {
  it('returns 8 lowercase alphanumeric characters that are never reserved', () => {
    for (let index = 0; index < 200; index += 1) {
      const slug = generateSlug();
      expect(slug).toHaveLength(GENERATED_SLUG_LENGTH);
      expect(slug).toMatch(/^[a-z0-9]{8}$/);
      expect(RESERVED_SLUGS.has(slug)).toBe(false);
    }
  });
});
