import { describe, expect, it } from 'vitest';
import { dateTimeInputValue } from '../../src/dashboard/format.js';
import {
  parseAnalyticsFilters,
  type AnalyticsFilters,
  type ParseFiltersResult,
} from '../../src/hits/filters.js';

const EXTENT = { from: '2026-01-01T00:00:00.000Z', to: '2026-01-31T12:00:00.000Z' };
const OPTIONS = { extent: EXTENT, versions: [1, 2] };

function ok(query: Record<string, unknown>): AnalyticsFilters {
  const result = parseAnalyticsFilters(query, OPTIONS);
  expect(result.ok, JSON.stringify(result)).toBe(true);
  if (!result.ok) throw new Error(result.error.message);
  return result.filters;
}

function fail(query: unknown): Extract<ParseFiltersResult, { ok: false }>['error'] {
  const result = parseAnalyticsFilters(query, OPTIONS);
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('expected the filters to be rejected');
  return result.error;
}

describe('parseAnalyticsFilters defaults', () => {
  it('shows the data extent, humans only, no version filter', () => {
    const filters = ok({});
    expect(filters).toEqual({
      from: EXTENT.from,
      to: EXTENT.to,
      kind: 'human',
      version: null,
      active: false,
    });
  });

  it('treats empty values as absent', () => {
    const filters = ok({ from: '', to: '', kind: '', version: '' });
    expect(filters.from).toBe(EXTENT.from);
    expect(filters.to).toBe(EXTENT.to);
    expect(filters.kind).toBe('human');
    expect(filters.version).toBeNull();
    expect(filters.active).toBe(false);
  });
});

describe('parseAnalyticsFilters boundaries', () => {
  it('expands a date-only from to the UTC day start and to to the day end', () => {
    const filters = ok({ from: '2026-01-05', to: '2026-01-05' });
    expect(filters.from).toBe('2026-01-05T00:00:00.000Z');
    expect(filters.to).toBe('2026-01-05T23:59:59.999Z');
  });

  it('keeps an ISO instant and normalizes its offset to UTC', () => {
    const filters = ok({ from: '2026-01-05T10:00:00+02:00', to: '2026-01-05T12:00:00.000Z' });
    expect(filters.from).toBe('2026-01-05T08:00:00.000Z');
    expect(filters.to).toBe('2026-01-05T12:00:00.000Z');
  });

  it('reads an offset-less timestamp as UTC and keeps seconds and milliseconds', () => {
    const filters = ok({ from: '2026-01-05T10:30', to: '2026-01-05T12:45:30.500' });
    expect(filters.from).toBe('2026-01-05T10:30:00.000Z');
    expect(filters.to).toBe('2026-01-05T12:45:30.500Z');
  });

  it('accepts start/end as aliases', () => {
    const filters = ok({ start: '2026-01-02', end: '2026-01-03' });
    expect(filters.from).toBe('2026-01-02T00:00:00.000Z');
    expect(filters.to).toBe('2026-01-03T23:59:59.999Z');
  });

  it.each([
    ['2026-02-31'],
    ['not-a-date'],
    ['2026-02-31T10:00'],
    ['2026-01-05T24:00'],
  ])('rejects from=%s', (from) => {
    expect(fail({ from })).toMatchObject({ field: 'from' });
  });

  it('rejects a to value it cannot parse', () => {
    expect(fail({ to: 'yesterday' })).toMatchObject({ field: 'to' });
  });

  it('rejects a reversed range', () => {
    expect(fail({ from: '2026-01-10', to: '2026-01-09' })).toMatchObject({ field: 'range' });
  });

  it('rejects a range longer than 366 days', () => {
    expect(fail({ from: '2025-01-01', to: '2026-01-03' })).toMatchObject({ field: 'range' });
    expect(ok({ from: '2025-01-01', to: '2026-01-01' }).from).toBe('2025-01-01T00:00:00.000Z');
  });

  it('rejects a repeated query parameter', () => {
    expect(fail({ from: ['2026-01-01', '2026-01-02'] })).toMatchObject({ field: 'from' });
  });
});

describe('parseAnalyticsFilters kind and version', () => {
  it.each([
    ['human', 'human'],
    ['humans', 'human'],
    ['bot', 'bot'],
    ['bots', 'bot'],
    ['all', 'all'],
    ['stacked', 'all'],
  ] as const)('maps kind=%s to %s', (raw, expected) => {
    expect(ok({ kind: raw }).kind).toBe(expected);
  });

  it('accepts type/filter aliases and lets kind win', () => {
    expect(ok({ type: 'bot' }).kind).toBe('bot');
    expect(ok({ filter: 'all' }).kind).toBe('all');
    expect(ok({ kind: 'human', type: 'bot' }).kind).toBe('human');
  });

  it('maps stacked=1/true to the stacked view', () => {
    expect(ok({ stacked: '1' }).kind).toBe('all');
    expect(ok({ stacked: 'true' }).kind).toBe('all');
    expect(ok({ stacked: '0' }).kind).toBe('human');
    expect(ok({ stacked: '1', kind: 'bot' }).kind).toBe('bot');
  });

  it('rejects an unknown kind', () => {
    expect(fail({ kind: 'robots' })).toMatchObject({ field: 'kind' });
  });

  it('accepts an existing target version', () => {
    expect(ok({ version: '2' }).version).toBe(2);
    expect(ok({ target: '1' }).version).toBe(1);
  });

  it('rejects a version the link does not have', () => {
    expect(fail({ version: '9' })).toMatchObject({ field: 'version' });
    expect(fail({ version: 'two' })).toMatchObject({ field: 'version' });
  });

  it('marks explicit filters as active', () => {
    expect(ok({ kind: 'human' }).active).toBe(true);
    expect(ok({ from: '2026-01-05' }).active).toBe(true);
    expect(ok({ version: '1' }).active).toBe(true);
    expect(ok({ stacked: '1' }).active).toBe(true);
  });
});

describe('dateTimeInputValue', () => {
  it.each([
    ['2026-01-05T23:59:59.999Z', '2026-01-05T23:59:59.999'],
    ['2026-01-05T10:30:00.000Z', '2026-01-05T10:30'],
    ['2026-01-05T10:30:15.000Z', '2026-01-05T10:30:15'],
    ['2026-01-05T10:30:00.500Z', '2026-01-05T10:30:00.5'],
    ['2026-01-05T12:30:00.000+02:00', '2026-01-05T10:30'],
  ])('normalizes %s to the HTML datetime-local value %s', (iso, expected) => {
    expect(dateTimeInputValue(iso)).toBe(expected);
  });

  it('returns an empty value for an unreadable instant', () => {
    expect(dateTimeInputValue('not-a-date')).toBe('');
  });

  it('round-trips an instant through the form value and the parser', () => {
    const from = '2026-01-05T10:30:15.250Z';
    const to = '2026-01-06T18:45:30.500Z';
    const filters = ok({ from: dateTimeInputValue(from), to: dateTimeInputValue(to) });
    expect(filters.from).toBe(from);
    expect(filters.to).toBe(to);
  });
});
