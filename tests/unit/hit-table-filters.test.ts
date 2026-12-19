import { describe, expect, it } from 'vitest';
import {
  buildHitFiltersView,
  defaultHitFilters,
  parseHitTableFilters,
} from '../../src/dashboard/hits/filters.js';
import type { ParseFilterOptions } from '../../src/dashboard/analytics/filters.js';

const options: ParseFilterOptions = {
  extent: { from: '2026-01-01T00:00:00.000Z', to: '2026-01-03T00:00:00.000Z' },
  versions: [1, 2],
};

function parse(query: unknown) {
  return parseHitTableFilters(query, options);
}

describe('parseHitTableFilters', () => {
  it('defaults to every kind, unlike the chart', () => {
    const result = parse({});
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.filters.kind).toBe('all');
    expect(result.filters.from).toBe(options.extent.from);
    expect(result.filters.to).toBe(options.extent.to);
    expect(result.filters.version).toBeNull();
    expect(result.filters.active).toBe(false);
  });

  it('treats empty strings as absent', () => {
    const result = parse({ kind: '', version: '', from: '' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.filters.kind).toBe('all');
    expect(result.filters.version).toBeNull();
  });

  it('honors an explicit kind, alias or stacked flag without injecting the default', () => {
    const cases: [Record<string, string>, string][] = [
      [{ kind: 'bot' }, 'bot'],
      [{ type: 'human' }, 'human'],
      [{ filter: 'all' }, 'all'],
      [{ stacked: '1' }, 'all'],
      [{ stacked: '0' }, 'human'],
    ];
    for (const [query, kind] of cases) {
      const result = parse(query);
      expect(result.ok, JSON.stringify(query)).toBe(true);
      if (result.ok) expect(result.filters.kind, JSON.stringify(query)).toBe(kind);
    }
  });

  it('accepts an existing version and marks the filters active', () => {
    const result = parse({ version: '2' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.filters.version).toBe(2);
    expect(result.filters.active).toBe(true);
  });

  it('rejects an unknown version on the version field', () => {
    const result = parse({ version: '9' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.field).toBe('version');
  });

  it('rejects a reversed range on the range field', () => {
    const result = parse({ from: '2026-01-03', to: '2026-01-01' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.field).toBe('range');
  });

  it('keeps the 366-day cap unless the caller lifts it', () => {
    const wide = {
      extent: { from: '2025-01-01T00:00:00.000Z', to: '2026-01-03T00:00:00.000Z' },
      versions: [1],
    };
    expect(parseHitTableFilters({}, wide).ok).toBe(false);
    expect(
      parseHitTableFilters({}, { ...wide, maxRangeDays: Number.POSITIVE_INFINITY }).ok,
    ).toBe(true);
  });
});

describe('buildHitFiltersView', () => {
  it('points the form and reset at the raw-hits anchor', () => {
    const view = buildHitFiltersView(
      '/links/acme',
      defaultHitFilters(options.extent.from, options.extent.to),
      [1, 2],
    );

    expect(view.action).toBe('/links/acme#raw-hits');
    expect(view.resetHref).toBe('/links/acme#raw-hits');
    expect(view.from).toBe('2026-01-01T00:00');
    expect(view.to).toBe('2026-01-03T00:00');
    expect(view.kindOptions.map((option) => option.label)).toEqual(['All hits', 'Humans', 'Bots']);
    expect(view.kindOptions.find((option) => option.checked)?.value).toBe('all');
    expect(view.versionOptions[0]).toEqual({ value: '', label: 'All versions', selected: true });
    expect(view.errorField).toBeNull();
  });

  it('marks the selected version and the rejected field', () => {
    const view = buildHitFiltersView(
      '/links/acme',
      { ...defaultHitFilters(options.extent.from, options.extent.to), kind: 'bot', version: 2, active: true },
      [1, 2],
      'version',
    );

    expect(view.active).toBe(true);
    expect(view.errorField).toBe('version');
    expect(view.kindOptions.find((option) => option.checked)?.value).toBe('bot');
    expect(view.versionOptions.find((option) => option.selected)?.value).toBe('2');
  });
});
