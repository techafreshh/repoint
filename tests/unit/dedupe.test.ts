import { beforeEach, describe, expect, it } from 'vitest';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';
import { createDedupe, DEDUPE_WINDOW_MS, type Dedupe } from '../../src/hits/dedupe.js';

const T = Date.parse('2025-06-01T12:00:00.000Z');
const VISITOR = 'a1b2c3d4e5f60718';

let db: Db;
let dedupe: Dedupe;
let firstLink: number;
let secondLink: number;

function iso(at: number): string {
  return new Date(at).toISOString();
}

function seedLink(slug: string): { linkId: number; targetId: number } {
  db.prepare('INSERT INTO links (user_id, slug) VALUES (1, ?)').run(slug);
  const link = db.prepare('SELECT id FROM links WHERE slug = ?').get(slug) as { id: number };
  db.prepare("INSERT INTO link_targets (link_id, version, target_url) VALUES (?, 1, 'https://example.com')").run(
    link.id,
  );
  const target = db.prepare('SELECT id FROM link_targets WHERE link_id = ? AND version = 1').get(link.id) as {
    id: number;
  };
  return { linkId: link.id, targetId: target.id };
}

function insertHit(linkId: number, ts: number, visitorHash = VISITOR, isDuplicate = 0): void {
  const target = db.prepare('SELECT id FROM link_targets WHERE link_id = ? AND version = 1').get(linkId) as {
    id: number;
  };
  db.prepare(
    `INSERT INTO hits (link_id, target_id, ts, visitor_hash, is_duplicate)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(linkId, target.id, iso(ts), visitorHash, isDuplicate);
}

beforeEach(() => {
  db = openDb(':memory:');
  migrate(db);
  db.prepare("INSERT INTO users (github_id, login) VALUES ('u1', 'alice')").run();
  firstLink = seedLink('first').linkId;
  secondLink = seedLink('second').linkId;
  dedupe = createDedupe(db);
});

describe('dedupe window', () => {
  it('is not a duplicate without a prior hit', () => {
    expect(dedupe.isDuplicate(firstLink, VISITOR, T)).toBe(false);
  });

  it('marks a repeat 10 seconds later as a duplicate', () => {
    insertHit(firstLink, T);
    expect(dedupe.isDuplicate(firstLink, VISITOR, T + 10_000)).toBe(true);
  });

  it('keeps the window inclusive at exactly 30 seconds', () => {
    insertHit(firstLink, T);
    expect(dedupe.isDuplicate(firstLink, VISITOR, T + DEDUPE_WINDOW_MS)).toBe(true);
  });

  it('starts a new window one millisecond past 30 seconds', () => {
    insertHit(firstLink, T);
    expect(dedupe.isDuplicate(firstLink, VISITOR, T + DEDUPE_WINDOW_MS + 1)).toBe(false);
  });

  it('slides: a hit 31 seconds after the latest prior hit is new even if the first is older', () => {
    insertHit(firstLink, T);
    insertHit(firstLink, T + 10_000);
    expect(dedupe.isDuplicate(firstLink, VISITOR, T + 41_000)).toBe(false);
    expect(dedupe.isDuplicate(firstLink, VISITOR, T + 39_000)).toBe(true);
  });

  it('scopes the window per link, not globally', () => {
    insertHit(firstLink, T);
    expect(dedupe.isDuplicate(secondLink, VISITOR, T + 5_000)).toBe(false);
    expect(dedupe.isDuplicate(firstLink, VISITOR, T + 5_000)).toBe(true);
  });

  it('ignores a different visitor hash on the same link', () => {
    insertHit(firstLink, T, VISITOR);
    expect(dedupe.isDuplicate(firstLink, 'ffffffffffffffff', T + 5_000)).toBe(false);
  });

  it('counts a prior row that was itself marked duplicate', () => {
    insertHit(firstLink, T);
    insertHit(firstLink, T + 5_000, VISITOR, 1);
    expect(dedupe.isDuplicate(firstLink, VISITOR, T + 10_000)).toBe(true);
  });

  it('ignores a future-dated row', () => {
    insertHit(firstLink, T + 60_000);
    expect(dedupe.isDuplicate(firstLink, VISITOR, T)).toBe(false);
  });

  it('never writes, updates or deletes raw rows', () => {
    insertHit(firstLink, T);
    const before = db.prepare('SELECT * FROM hits ORDER BY id').all();
    dedupe.isDuplicate(firstLink, VISITOR, T + 1_000);
    dedupe.isDuplicate(firstLink, VISITOR, T + 40_000);
    expect(db.prepare('SELECT * FROM hits ORDER BY id').all()).toEqual(before);
  });
});
