import { describe, expect, it } from 'vitest';
import {
  expiryBadge,
  healthBadge,
  toLinksViewModel,
} from '../../src/dashboard/links/view-model.js';
import type { LinkSummary } from '../../src/links/service.js';
import { dashboardTemplateSource, expectFieldsRendered } from '../helpers/dashboard-templates.js';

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
    expiresAt: null,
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

describe('expiryBadge', () => {
  const NOW = new Date('2026-06-01T12:00:00.000Z');

  it('has no badge for a link that never expires', () => {
    expect(expiryBadge(null, NOW)).toBeNull();
    expect(expiryBadge(undefined, NOW)).toBeNull();
  });

  it('labels a future expiry with the warning badge', () => {
    expect(expiryBadge('2026-06-02T03:04:00.000Z', NOW)).toEqual({
      state: 'scheduled',
      label: 'Expires 2026-06-02 03:04 UTC',
      badgeClass: 'badge badge-warn',
    });
  });

  it('labels a past expiry as the muted Expired badge', () => {
    expect(expiryBadge('2026-06-01T11:59:00.000Z', NOW)).toEqual({
      state: 'expired',
      label: 'Expired',
      badgeClass: 'badge',
    });
  });

  it('fails closed on an unreadable stored value', () => {
    expect(expiryBadge('not-a-date', NOW)?.state).toBe('expired');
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
      repointsLabel: '2',
      humanClicks: 4,
      expiry: null,
    });
  });

  it('shows Unlimited for an uncapped plan instead of a clamped count', () => {
    const [item] = toLinksViewModel([summary({ repointCount: 5, repointsRemaining: null })]).items;
    expect(item?.repointsLabel).toBe('Unlimited');
  });

  it('carries the expiry badge into each row', () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const past = new Date(Date.now() - 86_400_000).toISOString();
    const [scheduled, expired] = toLinksViewModel([
      summary({ expiresAt: future }),
      summary({ slug: 'second', expiresAt: past }),
    ]).items;
    expect(scheduled?.expiry?.state).toBe('scheduled');
    expect(scheduled?.expiry?.label).toMatch(/^Expires /);
    expect(expired?.expiry).toEqual({ state: 'expired', label: 'Expired', badgeClass: 'badge' });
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

describe('list template coverage', () => {
  const source = dashboardTemplateSource();

  it('renders every page field', () => {
    expectFieldsRendered(toLinksViewModel([summary()]), 'view', source);
  });

  it('renders every list row field', () => {
    for (const item of toLinksViewModel([summary()]).items) {
      expectFieldsRendered(item, 'item', source);
    }
  });

  it('renders every expiry badge field', () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const [item] = toLinksViewModel([summary({ expiresAt: future })]).items;
    expect(item?.expiry).not.toBeNull();
    expectFieldsRendered(item?.expiry ?? {}, 'item.expiry', source);
  });
});
