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
import { csrfHeaders } from '../helpers/csrf.js';
import { seedInstant } from '../helpers/seed-time.js';

let dir: string;
let db: Db;
let app: FastifyInstance;
let config: Config;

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
    payload: { targetUrl, confirmWarning: true },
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

type HitKind = 'human' | 'bot' | 'duplicate';

function insertHit(linkId: number, targetId: number, ts: string, kind: HitKind): void {
  db.prepare(
    'INSERT INTO hits (link_id, target_id, ts, bot_name, is_duplicate) VALUES (?, ?, ?, ?, ?)',
  ).run(linkId, targetId, ts, kind === 'bot' ? 'Slackbot-LinkExpanding' : null, kind === 'duplicate' ? 1 : 0);
}

/** 10 human / 3 bot / 2 duplicate across two versions, at known timestamps. */
async function seedDataset(slug = 'acme-demo'): Promise<{ linkId: number; v1: number; v2: number }> {
  const cookie = await devCookie();
  await createLink(cookie, slug);
  await repoint(cookie, slug, 'https://example.com/b');
  const ids = linkTargets(slug);
  db.prepare('UPDATE link_targets SET created_at = ? WHERE id = ?').run(seedInstant(2, 10), ids.v1);
  db.prepare('UPDATE link_targets SET created_at = ? WHERE id = ?').run(seedInstant(1, 15), ids.v2);
  for (let i = 0; i < 4; i += 1) insertHit(ids.linkId, ids.v1, seedInstant(2, 10, 5), 'human');
  insertHit(ids.linkId, ids.v1, seedInstant(2, 11, 5), 'bot');
  for (let i = 0; i < 6; i += 1) insertHit(ids.linkId, ids.v2, seedInstant(1, 15, 5), 'human');
  for (let i = 0; i < 2; i += 1) insertHit(ids.linkId, ids.v2, seedInstant(1, 16, 5), 'bot');
  for (let i = 0; i < 2; i += 1) insertHit(ids.linkId, ids.v2, seedInstant(1, 17, 5), 'duplicate');
  return ids;
}

function get(url: string, cookie?: string) {
  return app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} });
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-read-api-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  config = testConfig(join(dir, 'test.db'));
  app = await buildApp({
    config,
    db,
    checkTarget: async () => ({ status: 'ok', detail: 'reachable' }),
  });
});

afterEach(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('GET /api/links', () => {
  it('requires a session', async () => {
    const response = await get('/api/links');
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'unauthorized' });
  });

  it('lists only the caller links with semantic fields', async () => {
    const cookie = await devCookie();
    await seedDataset('mine-demo');
    await createLink(userCookie('gh-other', 'other'), 'theirs-demo');

    const response = await get('/api/links', cookie);
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const body = response.json();
    expect(body.count).toBe(1);
    expect(body.items).toHaveLength(1);
    const [item] = body.items;
    expect(item).toMatchObject({
      slug: 'mine-demo',
      shortUrl: 'http://localhost:3000/mine-demo',
      version: 2,
      health: 'ok',
      repointCount: 1,
      repointsRemaining: 2,
      humanClicks: 10,
      expired: false,
    });
    expect(typeof item.createdAt).toBe('string');
  });
});

describe('GET /api/links/:slug', () => {
  it('answers 401 -> 404 -> 403 -> 200 in that order', async () => {
    expect((await get('/api/links/nope-demo')).statusCode).toBe(401);

    const cookie = await devCookie();
    expect((await get('/api/links/nope-demo', cookie)).json()).toEqual({ error: 'not_found' });

    await createLink(userCookie('gh-other', 'other'), 'theirs-demo');
    expect((await get('/api/links/theirs-demo', cookie)).statusCode).toBe(403);

    await createLink(cookie, 'mine-demo');
    expect((await get('/api/links/mine-demo', cookie)).statusCode).toBe(200);
  });

  it('returns the active target, allowance and immutable history', async () => {
    const cookie = await devCookie();
    await seedDataset('mine-demo');

    const body = (await get('/api/links/mine-demo', cookie)).json();
    expect(body.link).toMatchObject({
      slug: 'mine-demo',
      shortUrl: 'http://localhost:3000/mine-demo',
      ownerLogin: 'dev',
      expired: false,
      repointsLeft: 2,
      repointLimit: 3,
      lastRepointWarning: false,
      limitReached: false,
      repointDisabled: false,
      repointDisabledReason: null,
      target: { version: 2, url: 'https://example.com/b', health: 'ok' },
    });
    expect(body.historyCount).toBe(2);
    expect(body.hasRepoints).toBe(true);
    expect(body.history).toHaveLength(2);
    const [v1, v2] = body.history;
    expect(v1).toMatchObject({ version: 1, isCurrent: false, transitionFrom: null });
    expect(v2).toMatchObject({ version: 2, isCurrent: true, transitionFrom: 1 });
    expect(v2.actorLogin).toBe('dev');
  });

  it('disables repointing for an expired link', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'old-demo');
    db.prepare("UPDATE links SET expires_at = '2020-01-01T00:00:00.000Z' WHERE slug = 'old-demo'").run();

    const body = (await get('/api/links/old-demo', cookie)).json();
    expect(body.link.expired).toBe(true);
    expect(body.link.repointDisabled).toBe(true);
    expect(body.link.repointDisabledReason).toContain('expired');
  });

  it('reports an uncapped plan as null allowance', async () => {
    const cookie = userCookie('gh-vip', 'vip');
    db.prepare("UPDATE users SET plan = 'unlimited' WHERE login = 'vip'").run();
    // seed the link with the vip account's own cookie
    const create = await app.inject({
      method: 'POST',
      url: '/api/links',
      headers: { ...(await csrfHeaders(app, cookie)), 'content-type': 'application/json' },
      payload: { slug: 'vip-demo', targetUrl: 'https://example.com/vip' },
    });
    expect(create.statusCode).toBe(201);

    const body = (await get('/api/links/vip-demo', cookie)).json();
    expect(body.link.repointsLeft).toBeNull();
    expect(body.link.repointLimit).toBeNull();
    expect(body.link.limitReached).toBe(false);
  });
});

describe('GET /api/links/:slug/analytics', () => {
  it('requires ownership', async () => {
    expect((await get('/api/links/nope-demo/analytics')).statusCode).toBe(401);
    const cookie = await devCookie();
    expect((await get('/api/links/nope-demo/analytics', cookie)).statusCode).toBe(404);
  });

  it('returns buckets whose totals are the summary', async () => {
    const cookie = await devCookie();
    await seedDataset('mine-demo');

    const response = await get('/api/links/mine-demo/analytics', cookie);
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.summary).toEqual({ human: 10, bot: 3, duplicate: 2 });
    expect(['hour', 'day']).toContain(body.unit);
    expect(body.filters).toMatchObject({ kind: 'human', version: null, active: false });
    expect(body.versions).toEqual([1, 2]);
    expect(body.hasHits).toBe(true);
    expect(body.filteredEmpty).toBe(false);
    const sums = body.buckets.reduce(
      (acc: { human: number; bot: number; duplicate: number }, bucket: { human: number; bot: number; duplicate: number }) => ({
        human: acc.human + bucket.human,
        bot: acc.bot + bucket.bot,
        duplicate: acc.duplicate + bucket.duplicate,
      }),
      { human: 0, bot: 0, duplicate: 0 },
    );
    expect(sums).toEqual(body.summary);
    expect(body.markers.map((marker: { version: number }) => marker.version)).toEqual([1, 2]);
  });

  it('keeps the summary unfiltered by kind', async () => {
    const cookie = await devCookie();
    await seedDataset('mine-demo');

    const body = (await get('/api/links/mine-demo/analytics?kind=bot', cookie)).json();
    expect(body.summary).toEqual({ human: 10, bot: 3, duplicate: 2 });
    expect(body.filters.kind).toBe('bot');
  });

  it('rejects an invalid range with the shared filter shape', async () => {
    const cookie = await devCookie();
    await seedDataset('mine-demo');

    const response = await get(
      '/api/links/mine-demo/analytics?from=2026-12-10&to=2026-12-01',
      cookie,
    );
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: 'invalid_filters',
      field: 'range',
    });
    expect(typeof response.json().message).toBe('string');
    expect(response.json().versions).toEqual([1, 2]);
  });
});

describe('GET /api/links/:slug/hits', () => {
  it('returns a bounded window with the full total and export links', async () => {
    const cookie = await devCookie();
    await seedDataset('mine-demo');

    const response = await get('/api/links/mine-demo/hits', cookie);
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.total).toBe(15);
    expect(body.shown).toBe(15);
    expect(body.truncated).toBe(false);
    expect(body.rowLimit).toBe(100);
    expect(body.rows).toHaveLength(15);
    expect(body.filters.kind).toBe('all');
    expect(body.exports.csv).toContain('/api/links/mine-demo/hits.csv?kind=all');
    expect(body.exports.json).toContain('/api/links/mine-demo/hits.json?kind=all');
    expect(body.rows[0]).toMatchObject({
      method: expect.any(String),
      version: expect.any(Number),
      duplicate: expect.any(Boolean),
    });
  });

  it('narrows rows to bots without hiding the raw log contract', async () => {
    const cookie = await devCookie();
    await seedDataset('mine-demo');

    const body = (await get('/api/links/mine-demo/hits?kind=bot', cookie)).json();
    expect(body.total).toBe(3);
    expect(body.rows.every((row: { bot: string | null }) => row.bot !== null)).toBe(true);
    expect(body.exports.csv).toContain('kind=bot');
  });

  it('rejects an unknown target version', async () => {
    const cookie = await devCookie();
    await seedDataset('mine-demo');

    const response = await get('/api/links/mine-demo/hits?version=99', cookie);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: 'invalid_filters', field: 'version' });
  });
});

describe('GET /api/account/sessions', () => {
  it('requires a session', async () => {
    expect((await get('/api/account/sessions')).statusCode).toBe(401);
  });

  it('lists the presented session and other live sessions', async () => {
    const cookie = await devCookie();
    const userId = (db.prepare("SELECT id FROM users WHERE login = 'dev'").get() as { id: number }).id;
    createSession(db, userId, config.sessionSecret);

    const body = (await get('/api/account/sessions', cookie)).json();
    expect(body.count).toBe(2);
    expect(body.otherCount).toBe(1);
    expect(body.items.filter((item: { current: boolean }) => item.current)).toHaveLength(1);
    expect(body.items[0]).toMatchObject({
      id: expect.stringMatching(/^[0-9a-f]{64}$/),
      current: expect.any(Boolean),
      createdAt: expect.any(String),
      lastActiveAt: expect.any(String),
      expiresAt: expect.any(String),
    });
  });

  it('revokes another session by id and refuses to sign out the current one silently', async () => {
    const cookie = await devCookie();
    const userId = (db.prepare("SELECT id FROM users WHERE login = 'dev'").get() as { id: number }).id;
    const other = createSession(db, userId, config.sessionSecret);
    const otherId = (db.prepare('SELECT id FROM sessions ORDER BY rowid DESC LIMIT 1').get() as { id: string }).id;

    const missing = await app.inject({
      method: 'POST',
      url: `/api/account/sessions/${other.token}/revoke`,
      headers: await csrfHeaders(app, cookie),
    });
    expect(missing.statusCode).toBe(404);

    const revoked = await app.inject({
      method: 'POST',
      url: `/api/account/sessions/${otherId}/revoke`,
      headers: await csrfHeaders(app, cookie),
    });
    expect(revoked.statusCode).toBe(200);
    expect(revoked.json()).toEqual({ revoked: true, current: false });
  });

  it('clears the cookie when the current session is revoked', async () => {
    const cookie = await devCookie();
    const currentId = (db.prepare('SELECT id FROM sessions ORDER BY rowid DESC LIMIT 1').get() as { id: string }).id;

    const response = await app.inject({
      method: 'POST',
      url: `/api/account/sessions/${currentId}/revoke`,
      headers: await csrfHeaders(app, cookie),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ revoked: true, current: true });
    expect(String(response.headers['set-cookie'])).toContain('repoint_session=;');
  });

  it('revokes every other session and requires CSRF', async () => {
    const cookie = await devCookie();
    const userId = (db.prepare("SELECT id FROM users WHERE login = 'dev'").get() as { id: number }).id;
    createSession(db, userId, config.sessionSecret);
    createSession(db, userId, config.sessionSecret);

    const withoutToken = await app.inject({
      method: 'POST',
      url: '/api/account/sessions/revoke-others',
      headers: { cookie },
    });
    expect(withoutToken.statusCode).toBe(403);

    const response = await app.inject({
      method: 'POST',
      url: '/api/account/sessions/revoke-others',
      headers: await csrfHeaders(app, cookie),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ revoked: 2 });
  });
});
