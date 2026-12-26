import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createSession } from '../../src/auth/session.js';
import { loadConfig, type Config } from '../../src/config.js';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';
import type { CheckFn } from '../../src/health/types.js';
import { csrfHeaders } from '../helpers/csrf.js';
import { seedInstant } from '../helpers/seed-time.js';

let dir: string;
let db: Db;
let app: FastifyInstance;
let config: Config;

interface SeededLink {
  linkId: number;
  v1: number;
  v2: number;
}

type HitKind = 'human' | 'bot' | 'duplicate';

interface AnalyticsBody {
  filters: { from: string; to: string; kind: string; version: number | null; active: boolean };
  extent: { from: string; to: string; capped: boolean };
  versions: number[];
  summary: { human: number; bot: number; duplicate: number };
  unit: 'hour' | 'day';
  rangeCapped: boolean;
  filteredEmpty: boolean;
  hasHits: boolean;
  buckets: { start: string; human: number; bot: number; duplicate: number; version: number | null }[];
  markers: { version: number; targetUrl: string; createdAt: string; selected: boolean }[];
  caveat: string;
}

const V1_CREATED = seedInstant(2, 10);
const V2_CREATED = seedInstant(1, 15);

function testConfig(databasePath: string): Config {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: databasePath,
    BASE_URL: 'http://localhost:3000',
    SESSION_SECRET: randomBytes(32).toString('hex'),
    IP_HASH_SECRET: randomBytes(32).toString('hex'),
    DEV_AUTH: '1',
    FREE_REPOINT_LIMIT: '3',
    FREE_LINK_LIMIT: '10',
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

function userCookie(githubId: string, login: string): string {
  const row = db
    .prepare('INSERT INTO users (github_id, login) VALUES (?, ?) RETURNING id')
    .get(githubId, login) as { id: number };
  return `repoint_session=${createSession(db, row.id, config.sessionSecret).token}`;
}

async function createLink(cookie: string, slug: string, targetUrl = 'https://example.com/a'): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/links',
    headers: { ...(await csrfHeaders(app, cookie)), 'content-type': 'application/json' },
    payload: { slug, targetUrl },
  });
  expect(response.statusCode, response.body).toBe(201);
}

async function repoint(cookie: string, slug: string, targetUrl: string): Promise<void> {
  const response = await app.inject({
    method: 'PATCH',
    url: `/api/links/${slug}/target`,
    headers: { ...(await csrfHeaders(app, cookie)), 'content-type': 'application/json' },
    payload: { targetUrl },
  });
  expect(response.statusCode, response.body).toBe(200);
}

function linkTargets(slug: string): { linkId: number; v1: number; v2: number } {
  const rows = db
    .prepare(
      `SELECT l.id AS linkId, t.id AS targetId, t.version
       FROM links l JOIN link_targets t ON t.link_id = l.id
       WHERE l.slug = ? ORDER BY t.version`,
    )
    .all(slug) as { linkId: number; targetId: number; version: number }[];
  const first = rows[0];
  const second = rows[1];
  if (!first || !second) throw new Error(`link ${slug} needs two target versions`);
  return { linkId: first.linkId, v1: first.targetId, v2: second.targetId };
}

function insertHit(
  linkId: number,
  targetId: number,
  ts: string,
  kind: HitKind,
  deviceClass: string | null = null,
): void {
  db.prepare(
    'INSERT INTO hits (link_id, target_id, ts, device_class, bot_name, is_duplicate) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(
    linkId,
    targetId,
    ts,
    deviceClass,
    kind === 'bot' ? 'Slackbot-LinkExpanding' : null,
    kind === 'duplicate' ? 1 : 0,
  );
}

/**
 * 10 human, 3 bot and 2 duplicates across two versions at known timestamps:
 * v1 has 4 human + 1 bot on the v1 day, v2 has 6 human + 2 bot + 2 duplicates
 * on the v2 day.
 */
async function seedDataset(slug = 'acme-demo'): Promise<SeededLink> {
  const cookie = await devCookie();
  await createLink(cookie, slug);
  await repoint(cookie, slug, 'https://example.com/b');
  const ids = linkTargets(slug);
  db.prepare('UPDATE link_targets SET created_at = ? WHERE id = ?').run(V1_CREATED, ids.v1);
  db.prepare('UPDATE link_targets SET created_at = ? WHERE id = ?').run(V2_CREATED, ids.v2);

  for (let i = 0; i < 4; i += 1) insertHit(ids.linkId, ids.v1, seedInstant(2, 10, 5), 'human');
  insertHit(ids.linkId, ids.v1, seedInstant(2, 11, 5), 'bot');
  for (let i = 0; i < 6; i += 1) insertHit(ids.linkId, ids.v2, seedInstant(1, 15, 5), 'human');
  for (let i = 0; i < 2; i += 1) insertHit(ids.linkId, ids.v2, seedInstant(1, 16, 5), 'bot');
  for (let i = 0; i < 2; i += 1) insertHit(ids.linkId, ids.v2, seedInstant(1, 17, 5), 'duplicate');
  return ids;
}

async function analytics(cookie: string, slug = 'acme-demo', query = '') {
  return app.inject({
    method: 'GET',
    url: `/api/links/${slug}/analytics${query}`,
    headers: { cookie },
  });
}

async function analyticsBody(cookie: string, slug = 'acme-demo', query = ''): Promise<AnalyticsBody> {
  const response = await analytics(cookie, slug, query);
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as AnalyticsBody;
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-analytics-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  config = testConfig(join(dir, 'test.db'));
  const checkTarget: CheckFn = async () => ({ status: 'ok', detail: 'reachable' });
  app = await buildApp({ config, db, checkTarget });
});

afterEach(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('GET /api/links/:slug/analytics access', () => {
  it('is 401 signed out, 404 for an unknown slug and 403 for a non-owner', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/links/acme-demo/analytics' })).statusCode).toBe(401);

    const cookie = await devCookie();
    expect((await analytics(cookie, 'missing-link')).statusCode).toBe(404);

    await createLink(cookie, 'acme-demo');
    expect((await analytics(userCookie('u2', 'bob'))).statusCode).toBe(403);
  });
});

describe('summary and markers', () => {
  it('reports 10 human clicks, 3 bot hits and 2 duplicates', async () => {
    await seedDataset();
    const body = await analyticsBody(await devCookie());
    expect(body.summary).toEqual({ human: 10, bot: 3, duplicate: 2 });
    // The summary is exactly the buckets the chart draws.
    const sums = body.buckets.reduce(
      (acc, bucket) => ({
        human: acc.human + bucket.human,
        bot: acc.bot + bucket.bot,
        duplicate: acc.duplicate + bucket.duplicate,
      }),
      { human: 0, bot: 0, duplicate: 0 },
    );
    expect(sums).toEqual(body.summary);
  });

  it('counts a device-classified bot with no named rule as a bot, not a human or duplicate', async () => {
    const ids = await seedDataset();
    // A curl hit: the device classifier says bot, no named rule matches, and
    // it repeats inside the dedupe window - bot still wins over duplicate.
    insertHit(ids.linkId, ids.v2, seedInstant(1, 18, 5), 'duplicate', 'bot');
    const cookie = await devCookie();

    const body = await analyticsBody(cookie);
    expect(body.summary).toEqual({ human: 10, bot: 4, duplicate: 2 });

    const list = await app.inject({ method: 'GET', url: '/api/links', headers: { cookie } });
    expect(list.json().items).toContainEqual(
      expect.objectContaining({ slug: 'acme-demo', humanClicks: 10 }),
    );
  });

  it('marks each target version at its creation timestamp', async () => {
    await seedDataset();
    const body = await analyticsBody(await devCookie());
    expect(body.markers.map((marker) => marker.version)).toEqual([1, 2]);
    expect(body.markers.map((marker) => marker.createdAt)).toEqual([V1_CREATED, V2_CREATED]);
    expect(body.versions).toEqual([1, 2]);
  });

  it('reports an empty analytics state for a link without hits', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'quiet');
    const body = await analyticsBody(cookie, 'quiet');
    expect(body.hasHits).toBe(false);
    expect(body.summary).toEqual({ human: 0, bot: 0, duplicate: 0 });
  });

  it('defaults to the last year instead of erroring for a link older than the range cap', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'long-retention');
    const row = db
      .prepare(
        `SELECT l.id AS linkId, t.id AS targetId
         FROM links l JOIN link_targets t ON t.link_id = l.id WHERE l.slug = ?`,
      )
      .get('long-retention') as { linkId: number; targetId: number };
    const old = seedInstant(400, 12);
    const oldDay = old.slice(0, 10);
    db.prepare('UPDATE link_targets SET created_at = ? WHERE id = ?').run(old, row.targetId);
    insertHit(row.linkId, row.targetId, old, 'human');
    insertHit(row.linkId, row.targetId, new Date().toISOString(), 'human');

    const capped = await analyticsBody(cookie, 'long-retention');
    expect(capped.extent.capped).toBe(true);
    expect(capped.rangeCapped).toBe(true);
    expect(capped.summary.human).toBe(1);

    const scoped = await analyticsBody(cookie, 'long-retention', `?from=${oldDay}&to=${oldDay}`);
    expect(scoped.rangeCapped).toBe(false);
    expect(scoped.summary.human).toBe(1);

    const list = await app.inject({ method: 'GET', url: '/api/links', headers: { cookie } });
    expect(list.json().items).toContainEqual(expect.objectContaining({ slug: 'long-retention', humanClicks: 2 }));
  });

  it('keeps the summary and markers when a filter excludes every hit', async () => {
    await seedDataset();
    const quietDay = seedInstant(0, 0).slice(0, 10);
    const body = await analyticsBody(await devCookie(), 'acme-demo', `?from=${quietDay}&to=${quietDay}`);
    expect(body.hasHits).toBe(true);
    expect(body.filteredEmpty).toBe(true);
    expect(body.summary).toEqual({ human: 0, bot: 0, duplicate: 0 });
    expect(body.markers).toEqual([]);
  });
});

describe('filters', () => {
  it('keeps the full summary when the chart is narrowed to bots', async () => {
    await seedDataset();
    const body = await analyticsBody(await devCookie(), 'acme-demo', '?kind=bot');
    expect(body.filters.kind).toBe('bot');
    expect(body.summary).toEqual({ human: 10, bot: 3, duplicate: 2 });
  });

  it('accepts the type alias and the stacked flag', async () => {
    await seedDataset();
    const cookie = await devCookie();
    expect((await analyticsBody(cookie, 'acme-demo', '?type=bot')).filters.kind).toBe('bot');
    expect((await analyticsBody(cookie, 'acme-demo', '?stacked=1')).filters.kind).toBe('all');
  });

  it('pre-fills exact instants, so re-applying the range keeps a mid-hour window', async () => {
    await seedDataset();
    const from = seedInstant(1, 15, 30);
    const to = seedInstant(1, 16, 30);
    const body = await analyticsBody(
      await devCookie(),
      'acme-demo',
      `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    );
    expect(body.filters.from).toBe(from);
    expect(body.filters.to).toBe(to);
  });

  it('narrows the summary to one UTC day', async () => {
    await seedDataset();
    const day = V1_CREATED.slice(0, 10);
    const body = await analyticsBody(await devCookie(), 'acme-demo', `?from=${day}&to=${day}`);
    expect(body.summary).toEqual({ human: 4, bot: 1, duplicate: 0 });
  });

  it('narrows the summary to one target version', async () => {
    await seedDataset();
    const body = await analyticsBody(await devCookie(), 'acme-demo', '?version=1');
    expect(body.filters.version).toBe(1);
    expect(body.summary).toEqual({ human: 4, bot: 1, duplicate: 0 });
  });

  it('rejects an unknown version with an inline error contract, not a 500', async () => {
    await seedDataset();
    const response = await analytics(await devCookie(), 'acme-demo', '?version=99');
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: 'invalid_filters', field: 'version' });
    expect(response.json().versions).toEqual([1, 2]);
  });

  it('rejects a reversed range', async () => {
    await seedDataset();
    const response = await analytics(await devCookie(), 'acme-demo', '?from=2026-12-10&to=2026-12-01');
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: 'invalid_filters', field: 'range' });
  });
});

describe('analytics reconciliation', () => {
  it('matches the dashboard list total and the raw hit table', async () => {
    const { linkId } = await seedDataset();
    const cookie = await devCookie();

    const expected = (
      db
        .prepare(
          "SELECT COUNT(*) AS count FROM hits WHERE link_id = ? AND COALESCE(device_class, '') <> 'bot' AND bot_name IS NULL AND is_duplicate = 0",
        )
        .get(linkId) as { count: number }
    ).count;
    expect(expected).toBe(10);

    const list = await app.inject({ method: 'GET', url: '/api/links', headers: { cookie } });
    expect(list.json().items).toContainEqual(expect.objectContaining({ slug: 'acme-demo', humanClicks: expected }));

    const body = await analyticsBody(cookie);
    expect(body.summary.human).toBe(expected);
  });
});

describe('analytics failure isolation', () => {
  it('answers 500 for analytics while the link detail still reads', async () => {
    // Safe to break hits here: beforeEach gives every test its own migrated database.
    await seedDataset();
    const cookie = await devCookie();
    db.exec('DROP TABLE hits');

    expect((await analytics(cookie)).statusCode).toBe(500);
    const detail = await app.inject({ method: 'GET', url: '/api/links/acme-demo', headers: { cookie } });
    expect(detail.statusCode).toBe(200);
  });
});
