import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';
import { FreeLinkLimitError } from '../../src/links/limits.js';
import { createLink } from '../../src/links/service.js';

// The CLI is the product here, so every case runs the real process against a
// real migrated database instead of calling the service functions directly.

interface CliResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

interface EventRow {
  type: string;
  linkId: number | null;
  userId: number | null;
  payload: Record<string, unknown>;
}

let dir: string;
let dbPath: string;
let db: Db;
let aliceId: number;
let bobId: number;
let alphaId: number;

function seedUser(githubId: string, login: string): number {
  return (
    db
      .prepare('INSERT INTO users (github_id, login) VALUES (?, ?) RETURNING id')
      .get(githubId, login) as { id: number }
  ).id;
}

interface SeedLinkOptions {
  targetUrl?: string;
  repointCount?: number;
  deletedAt?: string | null;
  expiresAt?: string | null;
}

function seedLink(userId: number, slug: string, options: SeedLinkOptions = {}): number {
  const link = db
    .prepare(
      'INSERT INTO links (user_id, slug, repoint_count, deleted_at, expires_at) VALUES (?, ?, ?, ?, ?) RETURNING id',
    )
    .get(
      userId,
      slug,
      options.repointCount ?? 0,
      options.deletedAt ?? null,
      options.expiresAt ?? null,
    ) as { id: number };
  if (options.targetUrl !== undefined) {
    const target = db
      .prepare('INSERT INTO link_targets (link_id, version, target_url) VALUES (?, 1, ?) RETURNING id')
      .get(link.id, options.targetUrl) as { id: number };
    db.prepare('UPDATE links SET active_target_id = ? WHERE id = ?').run(target.id, link.id);
  }
  return link.id;
}

function runAdmin(...args: string[]): CliResult {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/admin.ts', ...args], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_PATH: dbPath,
      BASE_URL: 'http://localhost:3000',
      FREE_LINK_LIMIT: '1',
      FREE_REPOINT_LIMIT: '3',
    },
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function jsonLines(stdout: string): Array<Record<string, unknown>> {
  return stdout
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

function events(type?: string): EventRow[] {
  const rows = (
    type === undefined
      ? db
          .prepare(
            'SELECT type, link_id AS linkId, user_id AS userId, payload_json AS payloadJson FROM events ORDER BY id',
          )
          .all()
      : db
          .prepare(
            'SELECT type, link_id AS linkId, user_id AS userId, payload_json AS payloadJson FROM events WHERE type = ? ORDER BY id',
          )
          .all(type)
  ) as Array<{ type: string; linkId: number | null; userId: number | null; payloadJson: string }>;
  return rows.map((row) => ({
    type: row.type,
    linkId: row.linkId,
    userId: row.userId,
    payload: JSON.parse(row.payloadJson) as Record<string, unknown>,
  }));
}

function repointCount(slug: string): number {
  return (
    db.prepare('SELECT repoint_count AS count FROM links WHERE slug = ?').get(slug) as {
      count: number;
    }
  ).count;
}

function linkOverride(login: string): number | null {
  return (
    db.prepare('SELECT link_limit_override AS override FROM users WHERE login = ?').get(login) as {
      override: number | null;
    }
  ).override;
}

function overrideById(id: number): number | null {
  return (
    db.prepare('SELECT link_limit_override AS override FROM users WHERE id = ?').get(id) as {
      override: number | null;
    }
  ).override;
}

function deletedAtBySlug(): Array<{ slug: string; deletedAt: string | null }> {
  return db
    .prepare('SELECT slug, deleted_at AS deletedAt FROM links ORDER BY id')
    .all() as Array<{ slug: string; deletedAt: string | null }>;
}

async function createAliceLink(targetUrl: string): Promise<void> {
  await createLink(db, {
    userId: aliceId,
    targetUrl,
    expiresAt: null,
    baseUrl: 'http://localhost:3000',
    repointLimit: 3,
    freeLinkLimit: 1,
    check: async () => ({ status: 'ok', detail: 'reachable' }),
  });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-admin-'));
  dbPath = join(dir, 'admin.db');
  db = openDb(dbPath);
  migrate(db);

  aliceId = seedUser('gh-alice', 'alice');
  bobId = seedUser('gh-bob', 'bob');
  alphaId = seedLink(aliceId, 'alpha', {
    targetUrl: 'https://example.com/alpha',
    repointCount: 3,
  });
  seedLink(aliceId, 'beta', {
    targetUrl: 'https://example.com/beta',
    deletedAt: '2026-01-02T03:04:05.000Z',
    expiresAt: '2026-02-01T00:00:00.000Z',
  });
  seedLink(bobId, 'gamma');
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('admin CLI list-links', () => {
  it('prints one JSON object per link with the contract fields', () => {
    const result = runAdmin('list-links');

    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    const rows = jsonLines(result.stdout);
    expect(rows.map((row) => row.slug)).toEqual(['alpha', 'beta', 'gamma']);
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual([
        'deleted_at',
        'expires_at',
        'owner',
        'repoint_count',
        'slug',
        'target_url',
      ]);
    }
    expect(rows[0]).toEqual({
      slug: 'alpha',
      owner: 'alice',
      target_url: 'https://example.com/alpha',
      repoint_count: 3,
      deleted_at: null,
      expires_at: null,
    });
    expect(rows[1]).toMatchObject({
      slug: 'beta',
      owner: 'alice',
      target_url: 'https://example.com/beta',
      deleted_at: '2026-01-02T03:04:05.000Z',
      expires_at: '2026-02-01T00:00:00.000Z',
    });
    expect(rows[2]).toMatchObject({ slug: 'gamma', owner: 'bob', target_url: null });
  });

  it('filters by owner login, case-insensitively', () => {
    const lower = runAdmin('list-links', '--user', 'alice');
    expect(lower.status).toBe(0);
    expect(jsonLines(lower.stdout).map((row) => row.slug)).toEqual(['alpha', 'beta']);

    const upper = runAdmin('list-links', '--user', 'ALICE');
    expect(upper.status).toBe(0);
    expect(jsonLines(upper.stdout).map((row) => row.slug)).toEqual(['alpha', 'beta']);
  });

  it('exits 1 with a clear message for an unknown login', () => {
    const result = runAdmin('list-links', '--user', 'nobody');
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('unknown login');
  });

  it('prints nothing and exits 0 when there are no links', () => {
    db.prepare('DELETE FROM links').run();
    const result = runAdmin('list-links');
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('');
  });
});

describe('admin CLI reset-repoints', () => {
  it('zeroes the count and records an admin_reset_repoints event', () => {
    const result = runAdmin('reset-repoints', 'alpha');

    expect(result.status).toBe(0);
    expect(repointCount('alpha')).toBe(0);
    expect(jsonLines(result.stdout)).toEqual([
      { slug: 'alpha', previous_repoint_count: 3, repoint_count: 0 },
    ]);

    const recorded = events('admin_reset_repoints');
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({ linkId: alphaId, userId: aliceId });
    expect(recorded[0]?.payload).toEqual({ slug: 'alpha', previousRepointCount: 3 });
  });

  it('resolves the slug case-insensitively and reports the canonical slug', () => {
    const result = runAdmin('reset-repoints', 'ALPHA');
    expect(result.status).toBe(0);
    expect(jsonLines(result.stdout)[0]?.slug).toBe('alpha');
    expect(repointCount('alpha')).toBe(0);
  });

  it('exits 1 for an unknown slug and writes no event', () => {
    const result = runAdmin('reset-repoints', 'missing');
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('unknown slug');
    expect(events('admin_reset_repoints')).toHaveLength(0);
  });
});

describe('admin CLI reset-limit', () => {
  it('grants unlimited links, records the event and soft-deletes nothing', async () => {
    await expect(createAliceLink('https://example.com/blocked')).rejects.toThrow(FreeLinkLimitError);
    const deletedBefore = deletedAtBySlug();

    const result = runAdmin('reset-limit', 'alice');

    expect(result.status).toBe(0);
    expect(linkOverride('alice')).toBe(-1);
    expect(deletedAtBySlug()).toEqual(deletedBefore);

    const recorded = events('admin_reset_limit');
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({ linkId: null, userId: aliceId });
    expect(recorded[0]?.payload).toEqual({
      login: 'alice',
      previousOverride: null,
      newOverride: -1,
      activeLinks: 1,
    });

    // The override is unlimited, not a one-slot bump: repeated creates work.
    await createAliceLink('https://example.com/second');
    await createAliceLink('https://example.com/third');
    const active = db
      .prepare('SELECT COUNT(*) AS count FROM links WHERE user_id = ? AND deleted_at IS NULL')
      .get(aliceId) as { count: number };
    expect(active.count).toBe(3);
  });

  it('reports only links that still occupy a plan slot', () => {
    seedLink(aliceId, 'expired', {
      targetUrl: 'https://example.com/expired',
      expiresAt: '2020-01-01T00:00:00.000Z',
    });
    seedLink(aliceId, 'scheduled', {
      targetUrl: 'https://example.com/scheduled',
      expiresAt: '2999-01-01T00:00:00.000Z',
    });

    const result = runAdmin('reset-limit', 'alice');

    expect(result.status).toBe(0);
    expect(linkOverride('alice')).toBe(-1);
    // alpha (no expiry) and scheduled count; expired and the soft-deleted beta do not.
    expect(jsonLines(result.stdout)).toEqual([
      {
        login: 'alice',
        previous_override: null,
        link_limit_override: -1,
        active_links: 2,
      },
    ]);

    const recorded = events('admin_reset_limit');
    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.payload).toEqual({
      login: 'alice',
      previousOverride: null,
      newOverride: -1,
      activeLinks: 2,
    });

    // Excluded from the count, not deleted or hidden: support can still see it.
    const listed = runAdmin('list-links', '--user', 'alice');
    expect(listed.status).toBe(0);
    expect(jsonLines(listed.stdout).find((row) => row.slug === 'expired')).toMatchObject({
      slug: 'expired',
      expires_at: '2020-01-01T00:00:00.000Z',
    });
  });

  it('exits 1 for an unknown login and changes nothing', () => {
    const result = runAdmin('reset-limit', 'nobody');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('unknown login');
    expect(events('admin_reset_limit')).toHaveLength(0);
  });
});

describe('admin CLI ambiguous login', () => {
  it.each(['alice', 'ALICE'])('refuses list-links when a second account holds %s', (login) => {
    const duplicateId = seedUser('gh-alice-2', login);

    const result = runAdmin('list-links', '--user', 'alice');

    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('ambiguous login');
    expect(result.stderr).toContain(`id ${aliceId}`);
    expect(result.stderr).toContain(`id ${duplicateId}`);
    expect(result.stderr.indexOf(`id ${aliceId}`)).toBeLessThan(
      result.stderr.indexOf(`id ${duplicateId}`),
    );
  });

  it('refuses reset-limit and changes neither account', () => {
    const duplicateId = seedUser('gh-alice-2', 'Alice');

    const result = runAdmin('reset-limit', 'alice');

    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('ambiguous login');
    expect(result.stderr).toContain(`id ${aliceId}`);
    expect(result.stderr).toContain(`id ${duplicateId}`);
    expect(overrideById(aliceId)).toBeNull();
    expect(overrideById(duplicateId)).toBeNull();
    expect(events('admin_reset_limit')).toHaveLength(0);
  });

  it('still resolves an unrelated login while another is ambiguous', () => {
    seedUser('gh-alice-2', 'alice');

    const result = runAdmin('reset-limit', 'bob');

    expect(result.status).toBe(0);
    expect(overrideById(bobId)).toBe(-1);
  });
});

describe('admin CLI argument validation', () => {
  const invalidInvocations: Array<[string, string[]]> = [
    ['no command', []],
    ['unknown command', ['nonsense']],
    ['missing reset-repoints slug', ['reset-repoints']],
    ['missing reset-limit login', ['reset-limit']],
    ['--user on a reset command', ['reset-repoints', 'alpha', '--user', 'alice']],
    ['extra positional on list-links', ['list-links', 'alice']],
  ];

  it.each(invalidInvocations)('exits 1 with usage on stderr for %s', (_label, args) => {
    const result = runAdmin(...args);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Usage:');
  });
});
