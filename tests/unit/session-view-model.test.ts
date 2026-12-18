import { describe, expect, it } from 'vitest';
import type { SessionSummary } from '../../src/auth/session.js';
import { toSessionsViewModel } from '../../src/dashboard/sessions/view-model.js';

function session(overrides: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id: 'a'.repeat(64),
    createdAt: '2026-01-02T03:04:05.000Z',
    expiresAt: '2026-02-01T03:04:05.000Z',
    lastActiveAt: '2026-01-02T03:04:05.000Z',
    current: false,
    ...overrides,
  };
}

describe('sessions view model', () => {
  it('marks exactly the current session and labels the actions', () => {
    const view = toSessionsViewModel([
      session({ id: 'b'.repeat(64), current: true }),
      session({ id: 'c'.repeat(64) }),
    ]);

    expect(view.count).toBe(2);
    expect(view.otherCount).toBe(1);
    expect(view.items[0]).toMatchObject({
      current: true,
      badgeLabel: 'This session',
      badgeClass: 'badge badge-ok',
      actionLabel: 'Sign out',
    });
    expect(view.items[1]).toMatchObject({
      current: false,
      badgeLabel: 'Other session',
      badgeClass: 'badge',
      actionLabel: 'Revoke',
    });
  });

  it('formats timestamps as UTC mono metadata with a raw-value fallback', () => {
    const view = toSessionsViewModel([
      session({ createdAt: '2026-01-02T03:04:05.000Z', expiresAt: 'not-a-date' }),
    ]);

    expect(view.items[0]?.createdAt).toBe('2026-01-02 03:04 UTC');
    expect(view.items[0]?.expiresAt).toBe('not-a-date');
  });

  it.each([
    ['revoked', 'success', 'Session revoked'],
    ['others', 'success', 'Other sessions signed out'],
    ['missing', 'warning', 'Session not found'],
  ] as const)('maps the %s notice to a %s alert', (notice, tone, title) => {
    const view = toSessionsViewModel([session()], notice);
    expect(view.notice).toMatchObject({ tone, title });
    expect(view.notice?.detail.length).toBeGreaterThan(0);
  });

  it('has no notice by default and handles an empty list', () => {
    const view = toSessionsViewModel([]);
    expect(view).toMatchObject({ items: [], count: 0, otherCount: 0, notice: null });
  });
});
