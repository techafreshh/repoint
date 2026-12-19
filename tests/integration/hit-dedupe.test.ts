import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.js';
import { loadConfig, type Config } from '../../src/config.js';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';
import type { CheckFn } from '../../src/health/types.js';
import { visitorHash } from '../../src/hits/visitor-hash.js';
import { listLinks } from '../../src/links/service.js';
import { fetchCsrfToken } from '../helpers/csrf.js';

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const checkTarget: CheckFn = async () => ({ status: 'ok', detail: 'reachable' });

let dir: string;
let db: Db;
let app: FastifyInstance;
let config: Config;

interface HitRow {
  id: number;
  link_id: number;
  target_id: number;
  ts: string;
  user_agent: string | null;
  visitor_hash: string | null;
  is_duplicate: number;
}

function testConfig(databasePath: string): Config {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: databasePath,
    BASE_URL: 'http://localhost:3000',
    SESSION_SECRET: randomBytes(32).toString('hex'),
    IP_HASH_SECRET: randomBytes(32).toString('hex'),
    DEV_AUTH: '1',
    TRUST_PROXY: '1',
    FREE_LINK_LIMIT: '10',
    FREE_REPOINT_LIMIT: '3',
  });
}

async function devCookie(): Promise<string> {
  const response = await app.inject({ method: 'GET', url: '/dev-login' });
  expect(response.statusCode).toBe(302);
  const setCookie = response.headers['set-cookie'];
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  if (!raw) throw new Error('dev-login did not set a cookie');
  return raw.split(';')[0] ?? '';
}

async function mutate(
  method: 'POST' | 'PATCH' | 'DELETE',
  url: string,
  cookie: string,
  payload?: Record<string, unknown>,
) {
  return app.inject({
    method,
    url,
    headers: {
      cookie,
      ...(payload ? { 'content-type': 'application/json' } : {}),
      'x-csrf-token': await fetchCsrfToken(app, cookie),
    },
    ...(payload ? { payload } : {}),
  });
}

async function createLink(cookie: string, slug: string): Promise<void> {
  const response = await mutate('POST', '/api/links', cookie, {
    slug,
    targetUrl: `https://example.com/${slug}`,
  });
  expect(response.statusCode, response.body).toBe(201);
}

async function hit(slug: string) {
  return app.inject({ method: 'GET', url: `/${slug}`, headers: { 'user-agent': DESKTOP_UA } });
}

function hitRows(): HitRow[] {
  return db.prepare('SELECT * FROM hits ORDER BY id').all() as HitRow[];
}

function userId(): number {
  const row = db.prepare('SELECT id FROM users ORDER BY id LIMIT 1').get() as { id: number };
  return row.id;
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-hit-dedupe-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  config = testConfig(join(dir, 'test.db'));
  app = await buildApp({ config, db, checkTarget });
});

afterEach(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('hit dedupe over HTTP', () => {
  it('marks the immediate repeat as duplicate and keeps both raw rows', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'burst');

    expect((await hit('burst')).statusCode).toBe(302);
    expect((await hit('burst')).statusCode).toBe(302);

    const rows = hitRows();
    expect(rows).toHaveLength(2);
    expect(rows[0]!.visitor_hash).toBe(rows[1]!.visitor_hash);
    expect(rows[0]!.is_duplicate).toBe(0);
    expect(rows[1]!.is_duplicate).toBe(1);

    // The raw export keeps the duplicate row, fully populated.
    const duplicates = db.prepare('SELECT * FROM hits WHERE is_duplicate = 1').all() as HitRow[];
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]).toMatchObject({
      id: rows[1]!.id,
      link_id: rows[1]!.link_id,
      target_id: rows[1]!.target_id,
      ts: rows[1]!.ts,
      user_agent: DESKTOP_UA,
      visitor_hash: rows[0]!.visitor_hash,
    });
    expect(db.prepare('SELECT COUNT(*) AS count FROM hits').get()).toEqual({ count: 2 });
  });

  it('dedupes per link, not globally', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'one');
    await createLink(cookie, 'two');

    expect((await hit('one')).statusCode).toBe(302);
    expect((await hit('two')).statusCode).toBe(302);

    const rows = hitRows();
    expect(rows).toHaveLength(2);
    expect(rows[0]!.visitor_hash).toBe(rows[1]!.visitor_hash);
    expect(rows.map((row) => row.is_duplicate)).toEqual([0, 0]);
  });

  it('starts a new window 31 seconds after the prior hit', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'later');

    expect((await hit('later')).statusCode).toBe(302);
    db.prepare('UPDATE hits SET ts = ?').run(new Date(Date.now() - 31_000).toISOString());
    expect((await hit('later')).statusCode).toBe(302);

    const rows = hitRows();
    expect(rows).toHaveLength(2);
    expect(rows[1]!.is_duplicate).toBe(0);
  });

  it('dedupes across UTC midnight while still rotating the stored hash', async () => {
    const midnight = Date.UTC(2025, 0, 2);
    let now = midnight - 5_000;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    const outer = app;
    let scoped: FastifyInstance | undefined;
    try {
      scoped = await buildApp({ config, db, checkTarget });
      app = scoped;

      const cookie = await devCookie();
      await createLink(cookie, 'inside');
      await createLink(cookie, 'outside');

      await hit('inside');
      await hit('outside');
      now = midnight + 5_000;
      await hit('inside');
      now = midnight + 26_000;
      await hit('outside');
    } finally {
      app = outer;
      clock.mockRestore();
      await scoped?.close();
    }

    const rows = hitRows();
    expect(rows.map((row) => row.is_duplicate)).toEqual([0, 0, 1, 0]);
    expect(rows[2]!.visitor_hash).not.toBe(rows[0]!.visitor_hash);
    expect(rows[2]!.visitor_hash).toBe(
      visitorHash(config.ipHashSecret, '127.0.0.1', 'desktop', midnight + 5_000),
    );
  });

  it('reconciles the human click count against the raw log', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'counted');
    const owner = userId();

    await hit('counted');
    await hit('counted');

    const summaries = listLinks(db, owner, config.freeRepointLimit);
    const summary = summaries.find((item) => item.slug === 'counted');
    expect(summary?.humanClicks).toBe(1);
    expect(db.prepare('SELECT COUNT(*) AS count FROM hits').get()).toEqual({ count: 2 });
  });
});
