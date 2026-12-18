import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';
import {
  deleteExpiredHits,
  startHitRetention,
  type RetentionSummary,
} from '../../src/hits/retention.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2030, 0, 1);
const OLD_UA = 'RetentionOld/1.0';
const RECENT_UA = 'RetentionRecent/1.0';

/** Polls a condition instead of guessing a fixed delay. */
async function until(condition: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 1_000; attempt += 1) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  throw new Error('condition not met');
}

let dir: string;
let db: Db;
let linkId: number;
let targetId: number;

function insertHit(ts: string, userAgent = 'Mozilla/5.0 fixture'): number {
  const result = db
    .prepare('INSERT INTO hits (link_id, target_id, ts, user_agent) VALUES (?, ?, ?, ?)')
    .run(linkId, targetId, ts, userAgent);
  return Number(result.lastInsertRowid);
}

function daysAgo(days: number, from = NOW): string {
  return new Date(from - days * DAY_MS).toISOString();
}

function hitIds(): number[] {
  return (db.prepare('SELECT id FROM hits ORDER BY id').all() as Array<{ id: number }>).map((row) => row.id);
}

function count(table: 'links' | 'link_targets' | 'events'): number {
  return (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-retention-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  const user = db
    .prepare("INSERT INTO users (github_id, login) VALUES ('1', 'owner') RETURNING id")
    .get() as { id: number };
  const link = db
    .prepare("INSERT INTO links (user_id, slug) VALUES (?, 'keep-me') RETURNING id")
    .get(user.id) as { id: number };
  linkId = link.id;
  const target = db
    .prepare("INSERT INTO link_targets (link_id, version, target_url) VALUES (?, 1, 'https://example.com/talk') RETURNING id")
    .get(linkId) as { id: number };
  targetId = target.id;
  db.prepare('UPDATE links SET active_target_id = ? WHERE id = ?').run(targetId, linkId);
  db.prepare("INSERT INTO events (link_id, user_id, type, payload_json) VALUES (?, ?, 'target_repointed', '{}')").run(
    linkId,
    user.id,
  );
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('deleteExpiredHits', () => {
  it('deletes a 31-day-old hit and keeps a 1-day-old hit at RETENTION_DAYS=30', () => {
    const old = insertHit(daysAgo(31), OLD_UA);
    const recent = insertHit(daysAgo(1), RECENT_UA);

    expect(deleteExpiredHits(db, 30, NOW)).toBe(1);
    expect(hitIds()).toEqual([recent]);
    expect(old).not.toBe(recent);
  });

  it('keeps a hit exactly at the cutoff and deletes one a millisecond older', () => {
    const exactly = insertHit(new Date(NOW - 30 * DAY_MS).toISOString());
    const older = insertHit(new Date(NOW - 30 * DAY_MS - 1).toISOString());

    expect(deleteExpiredHits(db, 30, NOW)).toBe(1);
    expect(hitIds()).toEqual([exactly]);
    expect(older).not.toBe(exactly);
  });

  it('leaves the link, its target versions and events intact', () => {
    insertHit(daysAgo(31));
    expect(deleteExpiredHits(db, 30, NOW)).toBe(1);

    expect(count('links')).toBe(1);
    expect(count('link_targets')).toBe(1);
    expect(count('events')).toBe(1);
    expect(db.prepare('SELECT active_target_id AS active FROM links WHERE id = ?').get(linkId)).toEqual({
      active: targetId,
    });
  });

  it('rejects a non-positive or fractional retention window without deleting anything', () => {
    insertHit(new Date(0).toISOString());

    for (const days of [0, -1, 1.5, Number.NaN]) {
      expect(() => deleteExpiredHits(db, days, NOW), String(days)).toThrow(/positive integer/);
    }
    expect(hitIds()).toHaveLength(1);
  });
});

describe('startHitRetention', () => {
  it('runs at boot, repeats on the interval and stops on request', async () => {
    insertHit(daysAgo(40));
    const summaries: RetentionSummary[] = [];
    const handle = startHitRetention(db, {
      retentionDays: 30,
      now: () => NOW,
      intervalMs: 20,
      onRun: (summary) => summaries.push(summary),
    });

    // The boot run is synchronous: the timer is not needed for the first pass.
    expect(summaries).toEqual([{ deleted: 1 }]);
    expect(hitIds()).toEqual([]);

    insertHit(daysAgo(40));
    await until(() => summaries.length === 2);
    expect(summaries[1]).toEqual({ deleted: 1 });

    handle.stop();
    insertHit(daysAgo(40));
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(summaries).toHaveLength(2);
    expect(hitIds()).toHaveLength(1);
  });

  it('reports a failed run through onError and keeps the rows', async () => {
    insertHit(daysAgo(40));
    const errors: unknown[] = [];
    const handle = startHitRetention(db, {
      retentionDays: 0,
      intervalMs: 20,
      onError: (error) => errors.push(error),
    });

    expect(errors).toHaveLength(1);
    expect(String(errors[0])).toMatch(/positive integer/);
    handle.stop();
    expect(hitIds()).toHaveLength(1);
  });
});
