import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  deleteExpiredSessions,
  startSessionPruning,
  type SessionPruneSummary,
} from '../../src/auth/session-pruning.js';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';

const NOW = Date.UTC(2030, 0, 1);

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
let userId: number;

function insertSession(id: string, expiresAt: number): string {
  db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)').run(
    id,
    userId,
    new Date(expiresAt).toISOString(),
  );
  return id;
}

function sessionIds(): string[] {
  return (db.prepare('SELECT id FROM sessions ORDER BY id').all() as Array<{ id: string }>).map(
    (row) => row.id,
  );
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-session-prune-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  const user = db
    .prepare("INSERT INTO users (github_id, login) VALUES ('1', 'owner') RETURNING id")
    .get() as { id: number };
  userId = user.id;
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('deleteExpiredSessions', () => {
  it('deletes rows at or past the cutoff and keeps one a millisecond in the future', () => {
    const past = insertSession('past', NOW - 1);
    const exactly = insertSession('exactly', NOW);
    const future = insertSession('future', NOW + 1);

    expect(deleteExpiredSessions(db, NOW)).toBe(2);
    expect(sessionIds()).toEqual([future]);
    expect(past).not.toBe(future);
    expect(exactly).not.toBe(future);
  });

  it('leaves the user intact and is a no-op on a second run', () => {
    insertSession('expired', NOW - 1_000);
    expect(deleteExpiredSessions(db, NOW)).toBe(1);
    expect(deleteExpiredSessions(db, NOW)).toBe(0);

    const user = db.prepare('SELECT count(*) AS n FROM users').get() as { n: number };
    expect(user.n).toBe(1);
  });
});

describe('startSessionPruning', () => {
  it('runs at boot, repeats on the interval and stops on request', async () => {
    insertSession('boot', NOW - 1);
    const summaries: SessionPruneSummary[] = [];
    const handle = startSessionPruning(db, {
      now: () => NOW,
      intervalMs: 20,
      onRun: (summary) => summaries.push(summary),
    });

    // The boot run is synchronous: the timer is not needed for the first pass.
    expect(summaries).toEqual([{ deleted: 1 }]);
    expect(sessionIds()).toEqual([]);

    insertSession('later', NOW - 1);
    await until(() => summaries.length === 2);
    expect(summaries[1]).toEqual({ deleted: 1 });

    handle.stop();
    insertSession('after-stop', NOW - 1);
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(summaries).toHaveLength(2);
    expect(sessionIds()).toEqual(['after-stop']);
  });

  it('reports a failed run through onError instead of throwing', () => {
    const closed = openDb(':memory:');
    closed.close();
    const errors: unknown[] = [];
    const handle = startSessionPruning(closed, {
      intervalMs: 20,
      onError: (error) => errors.push(error),
    });

    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeInstanceOf(Error);
    handle.stop();
  });
});
