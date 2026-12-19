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

async function dashboard(cookie?: string) {
  return app.inject({
    method: 'GET',
    url: '/dashboard',
    headers: cookie ? { cookie } : {},
  });
}

function linkIds(slug: string): { linkId: number; targetId: number } {
  const row = db
    .prepare(
      `SELECT l.id AS linkId, t.id AS targetId
       FROM links l JOIN link_targets t ON t.link_id = l.id
       WHERE l.slug = ?`,
    )
    .get(slug) as { linkId: number; targetId: number };
  return row;
}

function insertHit(linkId: number, targetId: number, kind: 'human' | 'bot' | 'duplicate'): void {
  db.prepare('INSERT INTO hits (link_id, target_id, bot_name, is_duplicate) VALUES (?, ?, ?, ?)').run(
    linkId,
    targetId,
    kind === 'bot' ? 'googlebot' : null,
    kind === 'duplicate' ? 1 : 0,
  );
}

/** One row's markup, so an assertion cannot pass on a neighbouring row. */
function rowFor(body: string, slug: string): string {
  const start = body.indexOf(`data-slug="${slug}"`);
  expect(start, `row ${slug} is missing`).toBeGreaterThanOrEqual(0);
  const next = body.indexOf('data-link-row', start + 1);
  return body.slice(start, next === -1 ? body.indexOf('</tbody>', start) : next);
}

/** The "Repoints left" cell of one row, so a count in another cell cannot satisfy it. */
function repointsCell(row: string): string {
  const label = row.indexOf('Repoints left');
  expect(label, 'repoints cell is missing').toBeGreaterThanOrEqual(0);
  return row.slice(label, row.indexOf('</td>', label));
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
});

describe('GET /dashboard empty state', () => {
  it('shows No links yet with an enabled create form', async () => {
    const response = await dashboard(await devCookie());
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('No links yet');
    for (const id of ['create-link-form', 'slug', 'targetUrl', 'expiresAt', 'slug-error', 'target-error', 'expires-error']) {
      expect(response.body, id).toContain(`id="${id}"`);
    }
    const submit = response.body.match(/<button[^>]*id="create-submit"[^>]*>/)?.[0] ?? '';
    expect(submit).toContain('type="submit"');
    expect(submit).not.toContain('disabled');
    const loading = response.body.match(/<div[^>]*id="links-loading"[^>]*>/)?.[0] ?? '';
    const loadingClasses = loading.match(/class="([^"]*)"/)?.[1]?.split(/\s+/) ?? [];
    expect(loadingClasses).toContain('hidden');
  });
});

describe('GET /dashboard populated state', () => {
  it('renders slug, detail link, target, health badge and human clicks', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', 'https://example.com/demo');
    const { linkId, targetId } = linkIds('acme-demo');
    db.prepare("UPDATE link_targets SET health_status = 'ok' WHERE id = ?").run(targetId);
    insertHit(linkId, targetId, 'human');
    insertHit(linkId, targetId, 'bot');
    insertHit(linkId, targetId, 'duplicate');

    const row = rowFor((await dashboard(cookie)).body, 'acme-demo');
    expect(row).toContain('href="/links/acme-demo"');
    expect(row).toContain('https://example.com/demo');
    expect(row).toContain('title="https://example.com/demo"');
    expect(row).toContain('badge-ok');
    expect(row).toContain('>ok<');
    expect(row).toContain('data-human-clicks="1"');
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

    const expected = (
      db
        .prepare(
          'SELECT COUNT(*) AS count FROM hits WHERE link_id = ? AND bot_name IS NULL AND is_duplicate = 0',
        )
        .get(linkId) as { count: number }
    ).count;
    expect(expected).toBe(2);

    const row = rowFor((await dashboard(cookie)).body, 'acme-demo');
    expect(row).toContain(`data-human-clicks="${expected}"`);
  });

  it('shows Unlimited repoints for a paid plan instead of a clamped 0', async () => {
    const cookie = userCookie('u-pro', 'pro-user', 'pro');
    await createLink(cookie, 'pro-demo');
    db.prepare("UPDATE links SET repoint_count = 5 WHERE slug = 'pro-demo'").run();

    const cell = repointsCell(rowFor((await dashboard(cookie)).body, 'pro-demo'));
    expect(cell).toContain('Unlimited');
    expect(cell).not.toContain('>0<');
  });

  it('maps unknown, warn and error health to their badges', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    const { targetId } = linkIds('acme-demo');

    // A pre-fix row has no health outcome; the boot re-check fills it later.
    db.prepare(
      'UPDATE link_targets SET health_status = NULL, health_detail = NULL, health_checked_at = NULL WHERE id = ?',
    ).run(targetId);
    const unknown = rowFor((await dashboard(cookie)).body, 'acme-demo');
    expect(unknown).toContain('>unknown<');
    expect(unknown).not.toContain('badge-ok');

    db.prepare("UPDATE link_targets SET health_status = 'warn' WHERE id = ?").run(targetId);
    expect(rowFor((await dashboard(cookie)).body, 'acme-demo')).toContain('badge-warn');

    db.prepare("UPDATE link_targets SET health_status = 'error' WHERE id = ?").run(targetId);
    expect(rowFor((await dashboard(cookie)).body, 'acme-demo')).toContain('badge-error');
  });
});

describe('GET /dashboard list failure', () => {
  it('keeps the page and create form, and shows the error alert', async () => {
    // Safe to break hits here: beforeEach gives every test its own migrated database.
    db.exec('DROP TABLE hits');
    const response = await dashboard(await devCookie());
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('Could not load links');
    expect(response.body).toContain('id="create-link-form"');
    expect(response.body).not.toContain('No links yet');
  });
});
