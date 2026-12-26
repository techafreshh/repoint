import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';
import {
  activeLinkCount,
  assertCanCreateLink,
  effectiveLinkLimit,
  FreeLinkLimitError,
  linkLimitOverride,
  UNLIMITED_LINK_OVERRIDE,
} from '../../src/links/limits.js';

const FREE_LINK_LIMIT = 1;

let db: Db;
let userId: number;

beforeEach(() => {
  db = openDb(':memory:');
  migrate(db);
  userId = (
    db.prepare("INSERT INTO users (github_id, login) VALUES ('u1', 'alice') RETURNING id").get() as {
      id: number;
    }
  ).id;
});

afterEach(() => {
  db.close();
});

function addActiveLink(slug: string, expiresAt: string | null = null): void {
  db.prepare('INSERT INTO links (user_id, slug, expires_at) VALUES (?, ?, ?)').run(
    userId,
    slug,
    expiresAt,
  );
}

function setOverride(value: number | null): void {
  db.prepare('UPDATE users SET link_limit_override = ? WHERE id = ?').run(value, userId);
}

function canCreate(): boolean {
  try {
    assertCanCreateLink(db, { userId, freeLinkLimit: FREE_LINK_LIMIT });
    return true;
  } catch (error) {
    if (error instanceof FreeLinkLimitError) return false;
    throw error;
  }
}

describe('active-link limit override', () => {
  it('defaults to the plan limit when no override is set', () => {
    expect(linkLimitOverride(db, userId)).toBeNull();
    expect(effectiveLinkLimit(db, userId, FREE_LINK_LIMIT)).toBe(FREE_LINK_LIMIT);
    expect(canCreate()).toBe(true);
    addActiveLink('one');
    expect(canCreate()).toBe(false);
  });

  it('uses a numeric override to raise or lower the cap', () => {
    addActiveLink('one');
    setOverride(2);
    expect(effectiveLinkLimit(db, userId, FREE_LINK_LIMIT)).toBe(2);
    expect(canCreate()).toBe(true);

    setOverride(0);
    expect(canCreate()).toBe(false);
  });

  it('treats the unlimited sentinel as no cap regardless of active links', () => {
    for (const slug of ['one', 'two', 'three', 'four', 'five']) addActiveLink(slug);
    setOverride(UNLIMITED_LINK_OVERRIDE);
    expect(canCreate()).toBe(true);
  });

  it('honors a numeric override on a paid plan', () => {
    db.prepare("UPDATE users SET plan = 'pro' WHERE id = ?").run(userId);
    addActiveLink('one');

    setOverride(2);
    expect(effectiveLinkLimit(db, userId, FREE_LINK_LIMIT)).toBe(2);
    expect(canCreate()).toBe(true);

    addActiveLink('two');
    expect(canCreate()).toBe(false);

    setOverride(0);
    expect(canCreate()).toBe(false);
  });

  it('keeps a paid plan unlimited without an override or with the sentinel', () => {
    db.prepare("UPDATE users SET plan = 'pro' WHERE id = ?").run(userId);
    for (const slug of ['one', 'two', 'three']) addActiveLink(slug);

    expect(effectiveLinkLimit(db, userId, FREE_LINK_LIMIT)).toBe(UNLIMITED_LINK_OVERRIDE);
    expect(canCreate()).toBe(true);

    setOverride(UNLIMITED_LINK_OVERRIDE);
    expect(canCreate()).toBe(true);
  });

  it('counts only links that are not soft-deleted', () => {
    addActiveLink('one');
    expect(canCreate()).toBe(false);
    db.prepare("UPDATE links SET deleted_at = '2026-01-01T00:00:00.000Z' WHERE slug = 'one'").run();
    expect(canCreate()).toBe(true);
  });

  it('does not count an expired link against the cap', () => {
    addActiveLink('expired', '2020-01-01T00:00:00.000Z');
    expect(canCreate()).toBe(true);
  });

  it('counts a link whose expiry is still ahead', () => {
    addActiveLink('scheduled', '2999-01-01T00:00:00.000Z');
    expect(canCreate()).toBe(false);
  });

  it('treats an expiry at now and an unreadable one as expired', () => {
    const now = new Date('2026-06-01T12:00:00.000Z');
    addActiveLink('boundary', now.toISOString());
    addActiveLink('unreadable', 'not-a-date');
    expect(activeLinkCount(db, userId, now)).toBe(0);
  });

  it('keeps enforcing a numeric override after an expired link is replaced', () => {
    addActiveLink('expired', '2020-01-01T00:00:00.000Z');
    setOverride(1);
    addActiveLink('live');
    expect(canCreate()).toBe(false);
  });
});
