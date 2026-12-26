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

function userCookie(githubId: string, login: string, plan = 'free'): string {
  const row = db
    .prepare('INSERT INTO users (github_id, login, plan) VALUES (?, ?, ?) RETURNING id')
    .get(githubId, login, plan) as { id: number };
  return `repoint_session=${createSession(db, row.id, config.sessionSecret).token}`;
}

async function createLink(cookie: string, slug: string, targetUrl = 'https://example.com/demo'): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/links',
    headers: { ...(await csrfHeaders(app, cookie)), 'content-type': 'application/json' },
    payload: { slug, targetUrl },
  });
  expect(response.statusCode).toBe(201);
}

function dashboard(cookie?: string) {
  return app.inject({ method: 'GET', url: '/dashboard', headers: cookie ? { cookie } : {} });
}

function linksApi(cookie: string) {
  return app.inject({ method: 'GET', url: '/api/links', headers: { cookie } });
}

interface ListItem {
  slug: string;
  targetUrl: string | null;
  version: number | null;
  health: string;
  repointsRemaining: number | null;
  humanClicks: number;
  expired: boolean;
}

async function listItems(cookie: string): Promise<ListItem[]> {
  const response = await linksApi(cookie);
  expect(response.statusCode).toBe(200);
  return (response.json() as { items: ListItem[] }).items;
}

async function itemFor(cookie: string, slug: string): Promise<ListItem> {
  const item = (await listItems(cookie)).find((candidate) => candidate.slug === slug);
  if (!item) throw new Error(`link ${slug} is missing from the list`);
  return item;
}

function linkIds(slug: string): { linkId: number; targetId: number } {
  return db
    .prepare(
      `SELECT l.id AS linkId, t.id AS targetId
       FROM links l JOIN link_targets t ON t.link_id = l.id
       WHERE l.slug = ?`,
    )
    .get(slug) as { linkId: number; targetId: number };
}

function insertHit(
  linkId: number,
  targetId: number,
  kind: 'human' | 'bot' | 'duplicate',
  deviceClass: string | null = null,
): void {
  db.prepare(
    'INSERT INTO hits (link_id, target_id, device_class, bot_name, is_duplicate) VALUES (?, ?, ?, ?, ?)',
  ).run(linkId, targetId, deviceClass, kind === 'bot' ? 'googlebot' : null, kind === 'duplicate' ? 1 : 0);
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-dashboard-'));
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

describe('GET /dashboard access', () => {
  it('is a 302 to /login without a session', async () => {
    const response = await dashboard();
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/login');
  });

  it('serves the SPA document to a signed-in caller', async () => {
    const response = await dashboard(await devCookie());
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toContain('<div id="root"');
    expect(response.body).toMatch(/src="\/static\/spa\/assets\/[^"]+\.js"/);
  });
});

describe('GET /api/links list', () => {
  it('is empty for a fresh account', async () => {
    const response = await linksApi(await devCookie());
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [], count: 0 });
  });

  it('returns slug, target, version, health and human clicks per link', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', 'https://example.com/demo');
    const { linkId, targetId } = linkIds('acme-demo');
    db.prepare("UPDATE link_targets SET health_status = 'ok' WHERE id = ?").run(targetId);
    insertHit(linkId, targetId, 'human');
    insertHit(linkId, targetId, 'bot');
    insertHit(linkId, targetId, 'duplicate');

    expect(await itemFor(cookie, 'acme-demo')).toMatchObject({
      slug: 'acme-demo',
      targetUrl: 'https://example.com/demo',
      version: 1,
      health: 'ok',
      humanClicks: 1,
      expired: false,
    });
  });

  it('reconciles human clicks against the raw hit table', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    const { linkId, targetId } = linkIds('acme-demo');
    insertHit(linkId, targetId, 'human');
    insertHit(linkId, targetId, 'human');
    insertHit(linkId, targetId, 'bot');
    insertHit(linkId, targetId, 'duplicate');
    insertHit(linkId, targetId, 'duplicate');
    // A curl hit: the device classifier says bot, no named rule matched and it
    // is not a duplicate, so the pre-fix predicate counted it as a human.
    insertHit(linkId, targetId, 'human', 'bot');

    // Restates HUMAN_HIT_SQL from src/hits/metrics.ts; importing it would move
    // both sides of the reconciliation together and hide a regression.
    const expected = (
      db
        .prepare(
          "SELECT COUNT(*) AS count FROM hits WHERE link_id = ? AND COALESCE(device_class, '') <> 'bot' AND bot_name IS NULL AND is_duplicate = 0",
        )
        .get(linkId) as { count: number }
    ).count;
    expect(expected).toBe(2);
    expect((await itemFor(cookie, 'acme-demo')).humanClicks).toBe(expected);
  });

  it('shows an uncapped plan as Unlimited (null) instead of a clamped 0', async () => {
    const cookie = userCookie('u-pro', 'pro-user', 'pro');
    await createLink(cookie, 'pro-demo');
    db.prepare("UPDATE links SET repoint_count = 5 WHERE slug = 'pro-demo'").run();

    expect((await itemFor(cookie, 'pro-demo')).repointsRemaining).toBeNull();
  });

  it('maps unknown, warn and error health into the public vocabulary', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    const { targetId } = linkIds('acme-demo');

    // A pre-fix row has no health outcome; the boot re-check fills it later.
    db.prepare(
      'UPDATE link_targets SET health_status = NULL, health_detail = NULL, health_checked_at = NULL WHERE id = ?',
    ).run(targetId);
    expect((await itemFor(cookie, 'acme-demo')).health).toBe('unknown');

    db.prepare("UPDATE link_targets SET health_status = 'warn' WHERE id = ?").run(targetId);
    expect((await itemFor(cookie, 'acme-demo')).health).toBe('warn');

    db.prepare("UPDATE link_targets SET health_status = 'error' WHERE id = ?").run(targetId);
    expect((await itemFor(cookie, 'acme-demo')).health).toBe('error');
  });

  it('answers 500 instead of a half-rendered page when the list query fails', async () => {
    // Safe to break hits here: beforeEach gives every test its own migrated database.
    db.exec('DROP TABLE hits');
    const response = await linksApi(await devCookie());
    expect(response.statusCode).toBe(500);
    expect(response.json()).toMatchObject({ error: 'internal_error' });
  });
});
