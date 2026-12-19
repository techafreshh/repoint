import { describe, expect, it } from 'vitest';
import { formatTimestamp } from '../../src/dashboard/format.js';
import { toLinkDetailViewModel } from '../../src/dashboard/links/view-model.js';
import type { TargetRepointEventRow } from '../../src/events/audit.js';
import type { LinkDetail } from '../../src/links/detail.js';
import type { TargetHistoryRow } from '../../src/links/targets.js';
import { dashboardTemplateSource, expectFieldsRendered } from '../helpers/dashboard-templates.js';

const OPTIONS = { baseUrl: 'https://repoint.test', repointLimit: 3 };

function target(overrides: Partial<TargetHistoryRow> = {}): TargetHistoryRow {
  return {
    id: 1,
    version: 1,
    targetUrl: 'https://example.com/a',
    healthStatus: 'ok',
    healthDetail: 'reachable',
    createdBy: 7,
    creatorLogin: 'dev',
    createdAt: '2026-01-01T10:00:00.000Z',
    ...overrides,
  };
}

function event(overrides: Partial<TargetRepointEventRow> = {}): TargetRepointEventRow {
  return {
    id: 1,
    userId: 7,
    actorLogin: 'dev',
    oldVersion: 1,
    newVersion: 2,
    healthStatus: 'ok',
    healthDetail: 'reachable',
    createdAt: '2026-01-02T10:00:00.000Z',
    ...overrides,
  };
}

function detail(overrides: Partial<LinkDetail> = {}): LinkDetail {
  return {
    linkId: 1,
    ownerId: 7,
    ownerLogin: 'dev',
    ownerPlan: 'free',
    slug: 'acme-demo',
    repointCount: 1,
    createdAt: '2026-01-01T10:00:00.000Z',
    expiresAt: null,
    activeTargetId: 2,
    activeVersion: 2,
    activeTargetUrl: 'https://example.com/b',
    activeHealthStatus: 'ok',
    activeHealthDetail: 'reachable',
    targets: [
      target(),
      target({ id: 2, version: 2, targetUrl: 'https://example.com/b', createdAt: '2026-01-02T10:00:00.000Z' }),
    ],
    events: [event()],
    ...overrides,
  };
}

describe('formatTimestamp', () => {
  it('formats an ISO timestamp as UTC mono metadata', () => {
    expect(formatTimestamp('2026-01-02T03:04:05.000Z')).toBe('2026-01-02 03:04 UTC');
  });

  it.each([null, '', 'not-a-date'])('returns null for %j', (value) => {
    expect(formatTimestamp(value)).toBeNull();
  });
});

describe('toLinkDetailViewModel summary', () => {
  it('shows the short URL, active target and N of M repoints left', () => {
    const view = toLinkDetailViewModel(detail(), OPTIONS);
    expect(view.shortUrl).toBe('https://repoint.test/acme-demo');
    expect(view.currentTargetUrl).toBe('https://example.com/b');
    expect(view.currentVersionLabel).toBe('v2');
    expect(view.health).toBe('ok');
    expect(view.healthBadgeClass).toBe('badge badge-ok');
    expect(view.repointsLeft).toBe(2);
    expect(view.repointLimit).toBe(3);
    expect(view.repointsLabel).toBe('2 of 3 repoints left');
    expect(view.lastRepointWarning).toBe(false);
    expect(view.limitReached).toBe(false);
  });

  it('warns on the final repoint', () => {
    const view = toLinkDetailViewModel(detail({ repointCount: 2 }), OPTIONS);
    expect(view.repointsLabel).toBe('1 of 3 repoints left');
    expect(view.lastRepointWarning).toBe(true);
    expect(view.limitReached).toBe(false);
  });

  it('reaches the limit state at the cap and never goes negative', () => {
    const view = toLinkDetailViewModel(detail({ repointCount: 3 }), OPTIONS);
    expect(view.repointsLabel).toBe('0 of 3 repoints left');
    expect(view.repointsLeft).toBe(0);
    expect(view.lastRepointWarning).toBe(false);
    expect(view.limitReached).toBe(true);
    expect(view.repointDisabled).toBe(true);
    expect(view.repointDisabledReason).toContain('repoint limit');
    expect(view.repointSubmitLabel).toBe('Upgrade to repoint more');

    expect(toLinkDetailViewModel(detail({ repointCount: 9 }), OPTIONS).repointsLeft).toBe(0);
  });

  it('shows unlimited repoints for a paid plan even past the free cap', () => {
    const view = toLinkDetailViewModel(detail({ ownerPlan: 'pro', repointCount: 3 }), OPTIONS);
    expect(view.repointsLabel).toBe('Unlimited repoints');
    expect(view.repointsLeft).toBeNull();
    expect(view.repointLimit).toBeNull();
    expect(view.lastRepointWarning).toBe(false);
    expect(view.limitReached).toBe(false);
    expect(view.repointDisabled).toBe(false);
    expect(view.repointSubmitLabel).toBe('Repoint target');
  });

  it('renders no expiry badge when no expiry is set', () => {
    const view = toLinkDetailViewModel(detail({ expiresAt: null }), OPTIONS);
    expect(view.expiry).toBeNull();
    expect(view.expired).toBe(false);
    expect(view.repointDisabled).toBe(false);
    expect(view.repointDisabledReason).toBeNull();
    expect(view.repointSubmitLabel).toBe('Repoint target');
  });

  it('renders a scheduled expiry as the warning badge and keeps repointing enabled', () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const view = toLinkDetailViewModel(detail({ expiresAt: future }), OPTIONS);
    expect(view.expiry?.state).toBe('scheduled');
    expect(view.expiry?.label).toMatch(/^Expires \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC$/);
    expect(view.expiry?.badgeClass).toBe('badge badge-warn');
    expect(view.expired).toBe(false);
    expect(view.repointDisabled).toBe(false);
  });

  it('disables repointing with a stated reason once expired', () => {
    const past = new Date(Date.now() - 86_400_000).toISOString();
    const view = toLinkDetailViewModel(detail({ expiresAt: past }), OPTIONS);
    expect(view.expiry).toEqual({ state: 'expired', label: 'Expired', badgeClass: 'badge' });
    expect(view.expired).toBe(true);
    expect(view.repointDisabled).toBe(true);
    expect(view.repointDisabledReason).toContain('expired');
    expect(view.repointSubmitLabel).toBe('Link expired');
  });

  it('lets expiry win over the repoint limit', () => {
    const past = new Date(Date.now() - 86_400_000).toISOString();
    const view = toLinkDetailViewModel(detail({ expiresAt: past, repointCount: 3 }), OPTIONS);
    expect(view.limitReached).toBe(true);
    expect(view.repointSubmitLabel).toBe('Link expired');
    expect(view.repointDisabledReason).toContain('expired');
  });

  it('maps an unknown health status to the neutral badge', () => {
    const view = toLinkDetailViewModel(detail({ activeHealthStatus: 'degraded' }), OPTIONS);
    expect(view.health).toBe('unknown');
    expect(view.healthBadgeClass).toBe('badge');
  });
});

describe('toLinkDetailViewModel history', () => {
  it('joins each target with its audit event transition', () => {
    const view = toLinkDetailViewModel(detail(), OPTIONS);
    expect(view.history.map((item) => item.version)).toEqual([1, 2]);
    expect(view.history[0]?.transitionLabel).toBeNull();
    expect(view.history[1]?.transitionLabel).toBe('v1 → v2');
    expect(view.hasRepoints).toBe(true);
    expect(view.historyCount).toBe(2);
  });

  it('marks only the active target as current', () => {
    const view = toLinkDetailViewModel(detail(), OPTIONS);
    expect(view.history.map((item) => item.isCurrent)).toEqual([false, true]);
  });

  it('prefers the event actor, then the target creator, then unknown', () => {
    const view = preferActor();
    expect(view.history[1]?.actorLabel).toBe('repointer');
    expect(view.history[2]?.actorLabel).toBe('creator');
    expect(view.history[3]?.actorLabel).toBe('unknown');
  });

  it('shows no repoints yet for a single target', () => {
    const view = toLinkDetailViewModel(
      detail({ targets: [target()], events: [], activeTargetId: 1, activeVersion: 1, repointCount: 0 }),
      OPTIONS,
    );
    expect(view.hasRepoints).toBe(false);
    expect(view.history).toHaveLength(1);
  });

  it('keeps a row with an unreadable event but drops its transition', () => {
    const view = toLinkDetailViewModel(
      detail({ events: [event({ oldVersion: null, newVersion: null })] }),
      OPTIONS,
    );
    expect(view.history[1]?.transitionLabel).toBeNull();
    expect(view.history[1]?.actorLabel).toBe('dev');
  });
});

function preferActor() {
  return toLinkDetailViewModel(
    detail({
      targets: [
        target(),
        target({ id: 2, version: 2, creatorLogin: 'creator' }),
        target({ id: 3, version: 3, creatorLogin: 'creator' }),
        target({ id: 4, version: 4, creatorLogin: null }),
      ],
      events: [
        event({ id: 1, newVersion: 2, actorLogin: 'repointer' }),
        event({ id: 2, newVersion: 3, actorLogin: null }),
        event({ id: 3, newVersion: 4, actorLogin: null }),
      ],
    }),
    OPTIONS,
  );
}

describe('detail template coverage', () => {
  const source = dashboardTemplateSource();

  it('renders every summary field', () => {
    expectFieldsRendered(toLinkDetailViewModel(detail(), OPTIONS), 'view', source);
  });

  it('renders every history row field', () => {
    for (const item of toLinkDetailViewModel(detail(), OPTIONS).history) {
      expectFieldsRendered(item, 'item', source);
    }
  });

  it('renders every expiry badge field', () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const { expiry } = toLinkDetailViewModel(detail({ expiresAt: future }), OPTIONS);
    expect(expiry).not.toBeNull();
    expectFieldsRendered(expiry ?? {}, 'view.expiry', source);
  });
});
