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
import type { CheckFn, HealthResult } from '../../src/health/types.js';
import { fetchCsrfToken } from '../helpers/csrf.js';

let dir: string;
let db: Db;
let app: FastifyInstance;
let config: Config;
let healthResult: HealthResult;

function testConfig(databasePath: string): Config {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: databasePath,
    BASE_URL: 'https://repoint.test',
    SESSION_SECRET: randomBytes(32).toString('hex'),
    IP_HASH_SECRET: randomBytes(32).toString('hex'),
    DEV_AUTH: '1',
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

function userCookie(githubId: string, login: string, plan = 'free'): string {
  const row = db
    .prepare('INSERT INTO users (github_id, login, plan) VALUES (?, ?, ?) RETURNING id')
    .get(githubId, login, plan) as { id: number };
  return `repoint_session=${createSession(db, row.id, config.sessionSecret).token}`;
}

async function mutate(
  method: 'POST' | 'PATCH',
  url: string,
  cookie: string,
  payload: Record<string, unknown>,
) {
  return app.inject({
    method,
    url,
    headers: {
      cookie,
      'content-type': 'application/json',
      'x-csrf-token': await fetchCsrfToken(app, cookie),
    },
    payload,
  });
}

async function createLink(
  cookie: string,
  slug: string,
  targetUrl = 'https://example.com/a',
  expiresAt?: string,
): Promise<void> {
  const payload: Record<string, unknown> = { slug, targetUrl };
  if (expiresAt) payload.expiresAt = expiresAt;
  const response = await mutate('POST', '/api/links', cookie, payload);
  expect(response.statusCode).toBe(201);
}

async function repoint(
  cookie: string,
  slug: string,
  targetUrl: string,
  confirmWarning = false,
): Promise<void> {
  const response = await mutate('PATCH', `/api/links/${slug}/target`, cookie, {
    targetUrl,
    confirmWarning,
  });
  expect(response.statusCode).toBe(200);
}

function detail(cookie?: string, slug = 'acme-demo') {
  return app.inject({ method: 'GET', url: `/links/${slug}`, headers: cookie ? { cookie } : {} });
}

/** One history row's markup, so an assertion cannot pass on a neighbouring row. */
function rowForVersion(body: string, version: number): string {
  const marker = `data-version="${version}"`;
  const start = body.indexOf(marker);
  expect(start, `version ${version} is missing`).toBeGreaterThanOrEqual(0);
  const rowStart = body.lastIndexOf('<tr', start);
  const next = body.indexOf('<tr', start + marker.length);
  const end = next === -1 ? body.indexOf('</tbody>', start) : next;
  return body.slice(rowStart, end);
}

function submitButton(body: string): string {
  return body.match(/<button[^>]*id="repoint-submit"[\s\S]*?<\/button>/)?.[0] ?? '';
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-detail-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  config = testConfig(join(dir, 'test.db'));
  healthResult = { status: 'ok', detail: 'reachable' };
  const checkTarget: CheckFn = async () => healthResult;
  app = await buildApp({ config, db, checkTarget });
});

afterEach(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('GET /links/:slug access', () => {
  it('redirects a signed-out visitor to /login', async () => {
    const response = await detail();
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/login');
  });

  it('returns 404 for an unknown slug', async () => {
    const response = await detail(await devCookie(), 'missing-link');
    expect(response.statusCode).toBe(404);
    expect(response.body).toContain('Link not found');
  });

  it('returns 404 for a soft-deleted link', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    db.prepare("UPDATE links SET deleted_at = '2026-01-01T00:00:00.000Z' WHERE slug = 'acme-demo'").run();

    const response = await detail(cookie);
    expect(response.statusCode).toBe(404);
  });

  it('returns 403 for a non-owner without leaking the target', async () => {
    await createLink(await devCookie(), 'acme-demo', 'https://example.com/secret-target');
    const response = await detail(userCookie('u2', 'bob'));
    expect(response.statusCode).toBe(403);
    expect(response.body).toContain('Not your link');
    expect(response.body).not.toContain('https://example.com/secret-target');
  });

  it('renders the owner page with summary, history and the v1 to v2 transition', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', 'https://example.com/a');
    await repoint(cookie, 'acme-demo', 'https://example.com/b');

    const response = await detail(cookie);
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('2 of 3 repoints left');
    expect(response.body).toContain('href="https://repoint.test/acme-demo"');
    expect(response.body).toContain('>https://repoint.test/acme-demo</a');
    expect(response.body).toContain('https://example.com/a');
    expect(response.body).toContain('https://example.com/b');
    expect(response.body).toContain('data-version="1"');
    expect(response.body).toContain('data-version="2"');
    expect(response.body).toContain('v1 → v2');
    expect(response.body).toContain('badge-ok');
    expect(response.body).toContain('current');

    const v2 = rowForVersion(response.body, 2);
    expect(v2).toContain('https://example.com/b');
    expect(v2).toContain('dev');
    expect(v2).toContain('reachable');
  });

  it('shows an expiry badge only when the link expires', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'expiring', 'https://example.com/a', '2030-01-02T03:04:00.000Z');
    await createLink(cookie, 'forever', 'https://example.com/b');

    const scheduled = (await detail(cookie, 'expiring')).body;
    expect(scheduled).toContain('Expires 2030-01-02 03:04 UTC');
    expect(scheduled).toContain('data-expiry-state="scheduled"');
    expect((await detail(cookie, 'forever')).body).not.toContain('data-expiry-state=');
  });
});

describe('GET /links/:slug repoint states', () => {
  it('warns before the third and final repoint', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    await repoint(cookie, 'acme-demo', 'https://example.com/b');
    await repoint(cookie, 'acme-demo', 'https://example.com/c');

    const response = await detail(cookie);
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('id="last-repoint-warning"');
    expect(response.body).toContain('Last repoint');
    expect(response.body).toContain('1 of 3 repoints left');
  });

  it('disables the form and shows the upgrade placeholder at the limit', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    for (const targetUrl of ['https://example.com/b', 'https://example.com/c', 'https://example.com/d']) {
      await repoint(cookie, 'acme-demo', targetUrl);
    }

    const response = await detail(cookie);
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('0 of 3 repoints left');
    expect(response.body).not.toContain('id="last-repoint-warning"');
    expect(response.body).toMatch(/<input[^>]*id="repoint-targetUrl"[^>]*disabled/);
    const button = submitButton(response.body);
    expect(button).toContain('disabled');
    expect(button).toContain('Upgrade to repoint more');
  });

  it('shows unlimited repoints and no numeric cap for a paid plan', async () => {
    const cookie = userCookie('u-pro', 'pro-user', 'pro');
    await createLink(cookie, 'acme-demo');
    db.prepare("UPDATE links SET repoint_count = 5 WHERE slug = 'acme-demo'").run();

    const response = await detail(cookie);
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('Unlimited repoints');
    expect(response.body).toContain('data-repoints-left=""');
    expect(response.body).not.toContain('data-repoints-left="0"');
    const input = response.body.match(/<input[^>]*id="repoint-targetUrl"[^>]*>/)?.[0] ?? '';
    expect(input).not.toContain('disabled');
  });

  it('keeps a confirmed warned target in the history with its actor and detail', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    healthResult = { status: 'warn', detail: 'target returned 404' };
    await repoint(cookie, 'acme-demo', 'https://example.com/b', true);

    const v2 = rowForVersion((await detail(cookie)).body, 2);
    expect(v2).toContain('badge-warn');
    expect(v2).toContain('target returned 404');
    expect(v2).toContain('dev');
  });

  it('renders an unreadable audit payload as a row without a transition', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    await repoint(cookie, 'acme-demo', 'https://example.com/b');
    db.prepare("UPDATE events SET payload_json = '{not json' WHERE link_id = (SELECT id FROM links WHERE slug = 'acme-demo')").run();

    const response = await detail(cookie);
    expect(response.statusCode).toBe(200);
    expect(rowForVersion(response.body, 2)).not.toContain('→');
    expect(rowForVersion(response.body, 2)).toContain('dev');
  });
});
