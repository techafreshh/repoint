import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';
import {
  recheckActiveTargets,
  startHealthRecheck,
  type RecheckSummary,
} from '../../src/health/recheck.js';
import type { HealthResult } from '../../src/health/types.js';

const NOW = new Date('2030-01-01T00:00:00.000Z');
const OLD = '2020-01-01T00:00:00.000Z';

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
let slugCounter = 0;

interface SeededTarget {
  linkId: number;
  targetId: number;
}

function seedTarget(
  targetUrl: string,
  options: { active?: boolean; deletedAt?: string; checkedAt?: string } = {},
): SeededTarget {
  slugCounter += 1;
  const link = db
    .prepare('INSERT INTO links (user_id, slug) VALUES (?, ?) RETURNING id')
    .get(userId, `link-${slugCounter}`) as { id: number };
  const target = db
    .prepare(
      `INSERT INTO link_targets (link_id, version, target_url, health_status, health_detail, health_checked_at)
       VALUES (?, 1, ?, ?, ?, ?) RETURNING id`,
    )
    .get(
      link.id,
      targetUrl,
      options.checkedAt === undefined ? null : 'ok',
      options.checkedAt === undefined ? null : 'old detail',
      options.checkedAt ?? null,
    ) as { id: number };

  if (options.active !== false) {
    db.prepare('UPDATE links SET active_target_id = ? WHERE id = ?').run(target.id, link.id);
  }
  if (options.deletedAt !== undefined) {
    db.prepare('UPDATE links SET deleted_at = ? WHERE id = ?').run(options.deletedAt, link.id);
  }
  return { linkId: link.id, targetId: target.id };
}

function healthRow(targetId: number): { status: string | null; detail: string | null; checkedAt: string | null } {
  return db
    .prepare(
      'SELECT health_status AS status, health_detail AS detail, health_checked_at AS checkedAt FROM link_targets WHERE id = ?',
    )
    .get(targetId) as { status: string | null; detail: string | null; checkedAt: string | null };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-recheck-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  userId = (
    db
      .prepare("INSERT INTO users (github_id, login) VALUES ('1', 'owner') RETURNING id")
      .get() as { id: number }
  ).id;
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('recheckActiveTargets', () => {
  it('checks only active targets and leaves inactive ones untouched', async () => {
    const first = seedTarget('https://fixture.test/a');
    const second = seedTarget('https://fixture.test/b');
    const inactive = seedTarget('https://fixture.test/inactive', {
      active: false,
      checkedAt: OLD,
    });

    const seen: string[] = [];
    const summary = await recheckActiveTargets(db, {
      check: async (url) => {
        seen.push(url);
        return { status: 'ok', detail: `checked ${url}` };
      },
      now: () => NOW,
    });

    expect(seen).toEqual(['https://fixture.test/a', 'https://fixture.test/b']);
    expect(summary).toEqual({ checked: 2, updated: 2, failed: 0 });
    for (const target of [first, second]) {
      expect(healthRow(target.targetId)).toEqual({
        status: 'ok',
        detail: expect.stringContaining('checked https://fixture.test/'),
        checkedAt: NOW.toISOString(),
      });
    }
    expect(healthRow(inactive.targetId)).toEqual({
      status: 'ok',
      detail: 'old detail',
      checkedAt: OLD,
    });
  });

  it('skips targets whose link is soft-deleted', async () => {
    seedTarget('https://fixture.test/live');
    seedTarget('https://fixture.test/gone', { deletedAt: OLD });

    const seen: string[] = [];
    const summary = await recheckActiveTargets(db, {
      check: async (url) => {
        seen.push(url);
        return { status: 'warn', detail: 'unverified' };
      },
      now: () => NOW,
    });

    expect(seen).toEqual(['https://fixture.test/live']);
    expect(summary).toEqual({ checked: 1, updated: 1, failed: 0 });
  });

  it('counts a failed check without aborting the pass', async () => {
    const broken = seedTarget('https://fixture.test/broken');
    const healthy = seedTarget('https://fixture.test/healthy');

    const summary = await recheckActiveTargets(db, {
      check: async (url) => {
        if (url.endsWith('/broken')) throw new Error('boom');
        return { status: 'ok', detail: 'fine' };
      },
      now: () => NOW,
    });

    expect(summary).toEqual({ checked: 2, updated: 1, failed: 1 });
    expect(healthRow(broken.targetId).checkedAt).toBeNull();
    expect(healthRow(healthy.targetId).checkedAt).toBe(NOW.toISOString());
  });

  it('stores a blocked result for a private target instead of probing it', async () => {
    const privateTarget = seedTarget('http://127.0.0.1:9/secret');

    const summary = await recheckActiveTargets(db, { now: () => NOW });

    expect(summary).toEqual({ checked: 1, updated: 1, failed: 0 });
    expect(healthRow(privateTarget.targetId)).toEqual({
      status: 'error',
      detail: 'blocked: non-public address',
      checkedAt: NOW.toISOString(),
    });
  });

  it('does nothing when the signal is already aborted', async () => {
    const target = seedTarget('https://fixture.test/aborted', { checkedAt: OLD });
    const controller = new AbortController();
    controller.abort();
    const seen: string[] = [];

    const summary = await recheckActiveTargets(db, {
      signal: controller.signal,
      check: async (url) => {
        seen.push(url);
        return { status: 'ok', detail: 'should not run' };
      },
      now: () => NOW,
    });

    expect(seen).toEqual([]);
    expect(summary).toEqual({ checked: 0, updated: 0, failed: 0 });
    expect(healthRow(target.targetId)).toEqual({
      status: 'ok',
      detail: 'old detail',
      checkedAt: OLD,
    });
  });
});

describe('startHealthRecheck', () => {
  it('runs once at boot and stops on request', async () => {
    seedTarget('https://fixture.test/boot');

    let runs = 0;
    let resolveFirst: (summary: RecheckSummary) => void = () => {};
    const firstRun = new Promise<RecheckSummary>((resolve) => {
      resolveFirst = resolve;
    });
    const handle = startHealthRecheck(db, {
      intervalMs: 60_000,
      check: async () => ({ status: 'ok', detail: 'fine' }),
      now: () => NOW,
      onRun: (summary) => {
        runs += 1;
        resolveFirst(summary);
      },
    });

    await expect(firstRun).resolves.toEqual({ checked: 1, updated: 1, failed: 0 });
    handle.stop();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(runs).toBe(1);
  });

  it('does not run again after stop even when the interval fires', async () => {
    seedTarget('https://fixture.test/interval');

    let runs = 0;
    let resolveFirst: () => void = () => {};
    const firstRun = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });
    const handle = startHealthRecheck(db, {
      intervalMs: 20,
      check: async () => ({ status: 'ok', detail: 'fine' }),
      onRun: () => {
        runs += 1;
        resolveFirst();
      },
    });

    await firstRun;
    handle.stop();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(runs).toBe(1);
  });

  it('stop aborts the in-flight pass and resolves only after it settles', async () => {
    const first = seedTarget('https://fixture.test/first');
    seedTarget('https://fixture.test/second');

    let release: (result: HealthResult) => void = () => {};
    const gate = new Promise<HealthResult>((resolve) => {
      release = resolve;
    });
    const seen: Array<{ url: string; signal: AbortSignal | undefined }> = [];
    const handle = startHealthRecheck(db, {
      intervalMs: 60_000,
      now: () => NOW,
      check: async (url, options) => {
        seen.push({ url, signal: options?.signal });
        return gate;
      },
    });

    await until(() => seen.length === 1);
    let stopped = false;
    const stop = handle.stop().then(() => {
      stopped = true;
    });

    expect(seen[0]?.signal?.aborted).toBe(true);
    expect(stopped).toBe(false);

    release({ status: 'ok', detail: 'late' });
    await stop;

    expect(stopped).toBe(true);
    expect(seen.map((entry) => entry.url)).toEqual(['https://fixture.test/first']);
    expect(healthRow(first.targetId)).toEqual({ status: null, detail: null, checkedAt: null });
  });

  it('stop is idempotent', async () => {
    seedTarget('https://fixture.test/idempotent');

    let runs = 0;
    let resolveFirst: () => void = () => {};
    const firstRun = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });
    const handle = startHealthRecheck(db, {
      intervalMs: 60_000,
      check: async () => ({ status: 'ok', detail: 'fine' }),
      onRun: () => {
        runs += 1;
        resolveFirst();
      },
    });

    await firstRun;
    await expect(handle.stop()).resolves.toBeUndefined();
    await expect(handle.stop()).resolves.toBeUndefined();
    expect(runs).toBe(1);
  });
});
