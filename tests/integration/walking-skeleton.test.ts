import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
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
    DEV_AUTH: '1',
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

async function devJsonHeaders(): Promise<Record<string, string>> {
  return { ...(await csrfHeaders(app, await devCookie())), 'content-type': 'application/json' };
}

async function createWalk(): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/links',
    headers: await devJsonHeaders(),
    payload: { slug: 'walk', targetUrl: 'https://example.com/a' },
  });
  expect(response.statusCode).toBe(201);
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-'));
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

describe('GET|HEAD /healthz', () => {
  it('reports ok when the database answers', async () => {
    const response = await app.inject({ method: 'GET', url: '/healthz' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ ok: true, db: 'ok', version: '0.1.0' });
    expect(typeof response.json().uptime).toBe('number');
  });

  it('answers HEAD with the same status, JSON content type and no body', async () => {
    const response = await app.inject({ method: 'HEAD', url: '/healthz' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body).toBe('');
  });

  it('reports 503 when the database fails', async () => {
    db.close();
    const response = await app.inject({ method: 'GET', url: '/healthz' });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ ok: false, db: 'error' });
  });

  it('answers HEAD with 503 and no body when the database fails', async () => {
    db.close();
    const response = await app.inject({ method: 'HEAD', url: '/healthz' });
    expect(response.statusCode).toBe(503);
    expect(response.body).toBe('');
  });
});

describe('GET /dev-login', () => {
  it('creates a dev session cookie and redirects to the dashboard', async () => {
    const response = await app.inject({ method: 'GET', url: '/dev-login' });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/dashboard');
    const setCookie = response.headers['set-cookie'];
    const raw = Array.isArray(setCookie) ? setCookie[0] ?? '' : String(setCookie);
    expect(raw).toContain('repoint_session=');
    expect(raw).toContain('HttpOnly');
    expect(raw).toContain('SameSite=Lax');
    expect(raw).toContain('Path=/');
  });

  it('is a 404 when DEV_AUTH is off', async () => {
    const disabled = await buildApp({ config: { ...config, devAuth: false }, db });
    const response = await disabled.inject({ method: 'GET', url: '/dev-login' });
    expect(response.statusCode).toBe(404);
    await disabled.close();
  });

  it('reuses one dev user across logins', async () => {
    await devCookie();
    await devCookie();
    const row = db.prepare("SELECT COUNT(*) AS count FROM users WHERE github_id = 'dev-local'").get() as {
      count: number;
    };
    expect(row.count).toBe(1);
  });
});

describe('GET /dashboard', () => {
  it('redirects to the login page without a session', async () => {
    const response = await app.inject({ method: 'GET', url: '/dashboard' });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/login');
  });

  it('renders the create form, empty state and theme toggle for a dev session', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/dashboard',
      headers: { cookie: await devCookie() },
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('id="slug-hint"');
    expect(response.body).toContain('aria-describedby="slug-hint"');
    expect(response.body).toContain('aria-pressed="false"');
    expect(response.body).toContain('role="alert"');
    expect(response.body).toContain('No links yet');
  });

  it('renders the app shell with primary nav, account menu and a disabled repoint control', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/dashboard',
      headers: { cookie: await devCookie() },
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('id="primary-nav"');
    expect(response.body).toContain('href="/dashboard"');
    expect(response.body).toContain('href="/docs"');
    expect(response.body).toContain('id="account-menu"');
    expect(response.body).toContain('data-account-menu-toggle');
    expect(response.body).toMatch(/<button[^>]*id="repoint-disabled"[^>]*\bdisabled\b/);
    expect(response.body).toContain('No links yet');
  });

  it('renders the created link row with its version', async () => {
    await createWalk();
    const response = await app.inject({
      method: 'GET',
      url: '/dashboard',
      headers: { cookie: await devCookie() },
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('data-slug="walk"');
    expect(response.body).toContain('href="/links/walk"');
    expect(response.body).toContain('v1');
  });
});

describe('GET /docs', () => {
  it('renders the design reference with the canonical tokens', async () => {
    const response = await app.inject({ method: 'GET', url: '/docs' });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('Design reference');
    expect(response.body).toContain('--color-accent');
    expect(response.body).toContain('#2563EB');
  });

  it('reserves docs as a slug', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/links',
      headers: await devJsonHeaders(),
      payload: { slug: 'docs', targetUrl: 'https://example.com' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'reserved_slug' });
  });
});

describe('POST /api/links', () => {
  it('creates a link with target version 1', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/links',
      headers: await devJsonHeaders(),
      payload: { slug: 'walk', targetUrl: 'https://example.com/a' },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      slug: 'walk',
      shortUrl: 'http://localhost:3000/walk',
      activeTarget: { version: 1, url: 'https://example.com/a' },
      repointsRemaining: 3,
    });
  });

  it('rejects a duplicate slug with 409', async () => {
    await createWalk();
    const response = await app.inject({
      method: 'POST',
      url: '/api/links',
      headers: await devJsonHeaders(),
      payload: { slug: 'walk', targetUrl: 'https://example.com/b' },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ error: 'slug_taken' });
  });

  it('rejects invalid slugs, reserved slugs and non-http targets with 400', async () => {
    const headers = await devJsonHeaders();
    const post = async (payload: Record<string, unknown>) =>
      app.inject({ method: 'POST', url: '/api/links', headers, payload });

    expect((await post({ slug: 'ab', targetUrl: 'https://example.com' })).json()).toEqual({ error: 'invalid_slug' });
    expect((await post({ slug: '-walk', targetUrl: 'https://example.com' })).json()).toEqual({ error: 'invalid_slug' });
    expect((await post({ slug: 'healthz', targetUrl: 'https://example.com' })).json()).toEqual({ error: 'reserved_slug' });
    expect((await post({ slug: 'walk', targetUrl: 'javascript:alert(1)' })).json()).toEqual({ error: 'invalid_target' });
    expect((await post({ slug: 'walk', targetUrl: 'ftp://example.com' })).json()).toEqual({ error: 'invalid_target' });
    expect((await post({ slug: 'walk', targetUrl: `https://example.com/${'a'.repeat(2048)}` })).json()).toEqual({
      error: 'invalid_target',
    });
  });

  it('requires a session', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/links',
      headers: { 'content-type': 'application/json' },
      payload: { slug: 'walk', targetUrl: 'https://example.com/a' },
    });
    expect(response.statusCode).toBe(401);
  });

  it('rolls the link back when the target insert fails', async () => {
    db.exec(
      "CREATE TRIGGER reject_target BEFORE INSERT ON link_targets BEGIN SELECT RAISE(ABORT, 'target rejected'); END;",
    );
    const response = await app.inject({
      method: 'POST',
      url: '/api/links',
      headers: await devJsonHeaders(),
      payload: { slug: 'walk', targetUrl: 'https://example.com/a' },
    });
    expect(response.statusCode).toBe(500);
    const row = db.prepare('SELECT COUNT(*) AS count FROM links').get() as { count: number };
    expect(row.count).toBe(0);
  });
});

describe('GET|HEAD /:slug', () => {
  it('redirects to the active target with the exact no-store headers', async () => {
    await createWalk();
    const response = await app.inject({ method: 'GET', url: '/walk' });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('https://example.com/a');
    expect(response.headers['cache-control']).toBe('no-store, no-cache, must-revalidate, max-age=0, private');
    expect(response.headers.pragma).toBe('no-cache');
    expect(response.headers.expires).toBe('0');
  });

  it('answers HEAD with the same headers and an empty body', async () => {
    await createWalk();
    const response = await app.inject({ method: 'HEAD', url: '/walk' });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('https://example.com/a');
    expect(response.headers['cache-control']).toBe('no-store, no-cache, must-revalidate, max-age=0, private');
    expect(response.headers.pragma).toBe('no-cache');
    expect(response.headers.expires).toBe('0');
    expect(response.body).toBe('');
  });

  it('returns a 404 page for an unknown slug', async () => {
    const response = await app.inject({ method: 'GET', url: '/missing' });
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.body).toContain('No link here');
  });

  it('answers HEAD for an unknown slug with a 404 and an empty body', async () => {
    const response = await app.inject({ method: 'HEAD', url: '/missing' });
    expect(response.statusCode).toBe(404);
    expect(response.body).toBe('');
  });

  it('renders the 404 with the signed-in shell for a session', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/missing',
      headers: { cookie: await devCookie() },
    });
    expect(response.statusCode).toBe(404);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toContain('No link here');
    expect(response.body).toContain('id="primary-nav"');
    expect(response.body).toContain('Signed in as');
    expect(response.body).toContain('action="/logout"');
    expect(response.body).toContain('Open dashboard');
    const csrf = response.body.match(/<meta name="csrf-token" content="([^"]+)"/);
    expect(csrf?.[1]).toBeTruthy();
  });

  it('keeps the signed-out 404 shell without a dashboard call to action', async () => {
    const response = await app.inject({ method: 'GET', url: '/missing' });
    expect(response.statusCode).toBe(404);
    expect(response.body).toContain('Not signed in');
    expect(response.body).toContain('Sign in with GitHub');
    expect(response.body).not.toContain('Open dashboard');
  });

  it('does not resolve the session on a successful redirect', async () => {
    await createWalk();
    const response = await app.inject({
      method: 'GET',
      url: '/walk',
      headers: { cookie: await devCookie() },
    });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('https://example.com/a');
    expect(response.headers['set-cookie']).toBeUndefined();
  });
});

describe('unmatched HTML routes', () => {
  it('renders the app-level 404 with the signed-in shell', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/no/such/path',
      headers: { cookie: await devCookie() },
    });
    expect(response.statusCode).toBe(404);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toContain('No link here');
    expect(response.body).toContain('Signed in as');
    expect(response.body).toContain('Open dashboard');
  });
});
