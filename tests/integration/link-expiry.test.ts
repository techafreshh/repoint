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
import { fetchCsrfToken } from '../helpers/csrf.js';

const NO_STORE = 'no-store, no-cache, must-revalidate, max-age=0, private';

let dir: string;
let db: Db;
let app: FastifyInstance;
let config: Config;
let healthCalls: string[];

function testConfig(databasePath: string): Config {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: databasePath,
    BASE_URL: 'http://localhost:3000',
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

function userCookie(githubId: string, login: string): string {
  const row = db
    .prepare('INSERT INTO users (github_id, login) VALUES (?, ?) RETURNING id')
    .get(githubId, login) as { id: number };
  return `repoint_session=${createSession(db, row.id, config.sessionSecret).token}`;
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

async function createLink(
  cookie: string,
  slug: string,
  options: { targetUrl?: string; expiresAt?: string } = {},
): Promise<void> {
  const response = await mutate('POST', '/api/links', cookie, {
    slug,
    targetUrl: options.targetUrl ?? `https://example.com/${slug}`,
    ...(options.expiresAt ? { expiresAt: options.expiresAt } : {}),
  });
  expect(response.statusCode, response.body).toBe(201);
  // Creation probes v1 itself; these tests count only repoint probes.
  healthCalls.length = 0;
}

function futureIso(ms = 86_400_000): string {
  return new Date(Date.now() + ms).toISOString();
}

function pastIso(ms = 60_000): string {
  return new Date(Date.now() - ms).toISOString();
}

/** The API rejects past expiries, so an already-expired fixture is aged directly. */
function expire(slug: string, expiresAt = pastIso()): void {
  db.prepare('UPDATE links SET expires_at = ? WHERE slug = ?').run(expiresAt, slug);
}

function linkCounts(slug: string): { targets: number; repoints: number; events: number } {
  const link = db
    .prepare(
      `SELECT l.id, l.repoint_count AS repoints,
              (SELECT COUNT(*) FROM link_targets t WHERE t.link_id = l.id) AS targets,
              (SELECT COUNT(*) FROM events e WHERE e.link_id = l.id) AS events
       FROM links l WHERE l.slug = ?`,
    )
    .get(slug) as { id: number; repoints: number; targets: number; events: number };
  return { targets: link.targets, repoints: link.repoints, events: link.events };
}

/** One dashboard row's markup, so an assertion cannot pass on a neighbouring row. */
function rowForSlug(body: string, slug: string): string {
  const marker = `data-slug="${slug}"`;
  const start = body.indexOf(marker);
  expect(start, `row ${slug} is missing`).toBeGreaterThanOrEqual(0);
  const rowStart = body.lastIndexOf('<tr', start);
  const next = body.indexOf('<tr', start + marker.length);
  const end = next === -1 ? body.indexOf('</tbody>', start) : next;
  return body.slice(rowStart, end);
}

function submitButton(body: string): string {
  return body.match(/<button[^>]*id="repoint-submit"[\s\S]*?<\/button>/)?.[0] ?? '';
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-expiry-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  config = testConfig(join(dir, 'test.db'));
  healthCalls = [];
  const checkTarget: CheckFn = async (url) => {
    healthCalls.push(url);
    return { status: 'ok', detail: 'reachable' };
  };
  app = await buildApp({ config, db, checkTarget });
});

afterEach(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('public /:slug expiry', () => {
  it('redirects while the expiry is in the future or absent', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'scheduled', { expiresAt: futureIso() });
    await createLink(cookie, 'forever');

    for (const slug of ['scheduled', 'forever']) {
      const response = await app.inject({ method: 'GET', url: `/${slug}` });
      expect(response.statusCode).toBe(302);
      expect(response.headers.location).toBe(`https://example.com/${slug}`);
    }
  });

  it('returns 410 with the expired page instead of redirecting', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    expire('acme-demo');

    const response = await app.inject({ method: 'GET', url: '/acme-demo' });
    expect(response.statusCode).toBe(410);
    expect(response.body).toContain('This link has expired');
    expect(response.body).toContain('acme-demo');
    expect(response.headers['cache-control']).toBe(NO_STORE);
    expect(response.headers.pragma).toBe('no-cache');
    expect(response.headers.expires).toBe('0');
  });

  it('answers HEAD with 410 and an empty body', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    expire('acme-demo');

    const response = await app.inject({ method: 'HEAD', url: '/acme-demo' });
    expect(response.statusCode).toBe(410);
    expect(response.body).toBe('');
  });

  it('keeps the removed page for a deleted link that is also expired', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    expire('acme-demo');
    expect((await mutate('DELETE', '/api/links/acme-demo', cookie)).statusCode).toBe(204);

    const response = await app.inject({ method: 'GET', url: '/acme-demo' });
    expect(response.statusCode).toBe(410);
    expect(response.body).toContain('This link was removed');
    expect(response.body).not.toContain('This link has expired');
  });

  it('fails closed when the stored expiry is unreadable', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    expire('acme-demo', 'not-a-date');

    const response = await app.inject({ method: 'GET', url: '/acme-demo' });
    expect(response.statusCode).toBe(410);
    expect(response.body).toContain('This link has expired');
  });
});

describe('repoint on an expired link', () => {
  it('answers 409 link_expired without probing or writing', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', { targetUrl: 'https://example.com/a' });
    expire('acme-demo');

    const response = await mutate('PATCH', '/api/links/acme-demo/target', cookie, {
      targetUrl: 'https://example.com/b',
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'link_expired' });
    expect(healthCalls).toEqual([]);
    expect(linkCounts('acme-demo')).toEqual({ targets: 1, repoints: 0, events: 0 });
  });

  it('wins over a used-up repoint allowance', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    db.prepare("UPDATE links SET repoint_count = 3, expires_at = ? WHERE slug = 'acme-demo'").run(
      pastIso(),
    );

    const response = await mutate('PATCH', '/api/links/acme-demo/target', cookie, {
      targetUrl: 'https://example.com/b',
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'link_expired' });
  });

  it('wins over the no-op target', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', { targetUrl: 'https://example.com/a' });
    expire('acme-demo');

    const response = await mutate('PATCH', '/api/links/acme-demo/target', cookie, {
      targetUrl: 'https://example.com/a',
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'link_expired' });
  });

  it('still answers 403 for a non-owner before reporting expiry', async () => {
    await createLink(await devCookie(), 'acme-demo');
    expire('acme-demo');

    const response = await mutate('PATCH', '/api/links/acme-demo/target', userCookie('u2', 'bob'), {
      targetUrl: 'https://example.com/b',
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'forbidden' });
  });

  it('repoints a scheduled link normally', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', { expiresAt: futureIso() });

    const response = await mutate('PATCH', '/api/links/acme-demo/target', cookie, {
      targetUrl: 'https://example.com/b',
    });
    expect(response.statusCode).toBe(200);
    expect(linkCounts('acme-demo')).toEqual({ targets: 2, repoints: 1, events: 1 });
  });
});

describe('dashboard expiry badges', () => {
  it('shows Expired in the expired row and Expires in the scheduled row', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'expired-one');
    await createLink(cookie, 'scheduled-one', { expiresAt: futureIso() });
    expire('expired-one');

    const response = await app.inject({ method: 'GET', url: '/dashboard', headers: { cookie } });
    expect(response.statusCode).toBe(200);
    const expiredRow = rowForSlug(response.body, 'expired-one');
    expect(expiredRow).toContain('data-expiry-state="expired"');
    expect(expiredRow).toContain('Expired');
    const scheduledRow = rowForSlug(response.body, 'scheduled-one');
    expect(scheduledRow).toContain('data-expiry-state="scheduled"');
    expect(scheduledRow).toContain('Expires ');
  });

  it('shows the expired badge and disables the repoint form on the detail page', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    expire('acme-demo');

    const response = await app.inject({
      method: 'GET',
      url: '/links/acme-demo',
      headers: { cookie },
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('data-expiry-state="expired"');
    expect(response.body).toContain('Expired');
    expect(response.body).toContain('id="expired-notice"');
    expect(response.body).toMatch(/<input[^>]*id="repoint-targetUrl"[^>]*disabled/);
    const button = submitButton(response.body);
    expect(button).toContain('disabled');
    expect(button).toContain('Link expired');
  });

  it('keeps the scheduled detail page repointable with the warning badge', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo', { expiresAt: futureIso() });

    const response = await app.inject({
      method: 'GET',
      url: '/links/acme-demo',
      headers: { cookie },
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('data-expiry-state="scheduled"');
    expect(response.body).toContain('Expires ');
    expect(response.body).not.toContain('id="expired-notice"');
    const button = submitButton(response.body);
    expect(button).not.toContain('disabled');
    expect(button).toContain('Repoint target');
  });
});
