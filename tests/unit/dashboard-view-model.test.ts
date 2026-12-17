import { describe, expect, it } from 'vitest';
import { healthBadge, toLinksViewModel } from '../../src/dashboard/links/view-model.js';
import type { LinkSummary } from '../../src/links/service.js';

function summary(overrides: Partial<LinkSummary> = {}): LinkSummary {
  return {
    slug: 'acme-demo',
    targetUrl: 'https://example.com/demo',
    version: 1,
    healthStatus: 'ok',
    repointCount: 1,
    repointsRemaining: 2,
    humanClicks: 4,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('healthBadge', () => {
  it.each([
    ['ok', 'ok'],
    ['warn', 'warn'],
    ['error', 'error'],
  ] as const)('passes %s through', (status, expected) => {
    expect(healthBadge(status)).toBe(expected);
  });

  it.each([null, 'degraded', '', 'OK'])('maps %j to unknown', (status) => {
    expect(healthBadge(status)).toBe('unknown');
  });
});

describe('toLinksViewModel', () => {
  it('reports the empty state for no links', () => {
    expect(toLinksViewModel([])).toEqual({ state: 'empty', items: [], count: 0 });
  });

  it('reports the error state even when rows were loaded', () => {
    expect(toLinksViewModel([summary()], true).state).toBe('error');
  });

  it('reports the ready state for loaded links', () => {
    const view = toLinksViewModel([summary(), summary({ slug: 'second' })]);
    expect(view.state).toBe('ready');
    expect(view.count).toBe(2);
  });

  it('shapes row display fields', () => {
    const [item] = toLinksViewModel([summary()]).items;
    expect(item).toEqual({
      slug: 'acme-demo',
      detailHref: '/links/acme-demo',
      versionLabel: 'v1',
      targetUrl: 'https://example.com/demo',
      targetTitle: 'https://example.com/demo',
      health: 'ok',
      healthBadgeClass: 'badge badge-ok',
      repointsLeft: 2,
      repointsLabel: '2 repoints left',
      humanClicks: 4,
    });
  });

  it('encodes the detail href and keeps clicks as a number', () => {
    const [item] = toLinksViewModel([summary({ slug: 'a/b', humanClicks: 0 })]).items;
    expect(item?.detailHref).toBe('/links/a%2Fb');
    expect(item?.humanClicks).toBe(0);
  });

  it('has no version label or target title for a link without an active target', () => {
    const [item] = toLinksViewModel([summary({ version: null, targetUrl: null })]).items;
    expect(item?.versionLabel).toBeNull();
    expect(item?.targetUrl).toBe('');
    expect(item?.targetTitle).toBe('No active target');
  });

  it.each([
    ['ok', 'badge badge-ok'],
    ['warn', 'badge badge-warn'],
    ['error', 'badge badge-error'],
    [null, 'badge'],
  ] as const)('maps health %j to its badge class', (status, expected) => {
    expect(toLinksViewModel([summary({ healthStatus: status })]).items[0]?.healthBadgeClass).toBe(expected);
  });
});
