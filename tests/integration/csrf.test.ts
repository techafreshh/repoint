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
import { fetchCsrfToken } from '../helpers/csrf.js';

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

function createLink(cookie: string, headers: Record<string, string> = {}, payload: Record<string, unknown> = {}) {
  return app.inject({
    method: 'POST',
    url: '/api/links',
    headers: { cookie, 'content-type': 'application/json', ...headers },
    payload: { slug: 'walk', targetUrl: 'https://example.com/a', ...payload },
  });
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-csrf-'));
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

describe('CSRF guard on API mutations', () => {
  it('rejects an authenticated POST /api/links without a token with the exact 403 body', async () => {
    const response = await createLink(await devCookie());
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'csrf' });
  });

  it('rejects a wrong token', async () => {
    const cookie = await devCookie();
    const response = await createLink(cookie, { 'x-csrf-token': 'not-the-token' });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'csrf' });
  });

  it('rejects a token minted for another session', async () => {
    const cookieA = await devCookie();
    const cookieB = await devCookie();
    const tokenA = await fetchCsrfToken(app, cookieA);

    const rejected = await createLink(cookieB, { 'x-csrf-token': tokenA });
    expect(rejected.statusCode).toBe(403);

    const accepted = await createLink(cookieB, { 'x-csrf-token': await fetchCsrfToken(app, cookieB) });
    expect(accepted.statusCode).toBe(201);
  });

  it('still answers 401 without a session, before any token check', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/links',
      headers: { 'content-type': 'application/json' },
      payload: { slug: 'walk', targetUrl: 'https://example.com/a' },
    });
    expect(response.statusCode).toBe(401);
  });

  it('lets safe methods through without a token', async () => {
    const response = await app.inject({ method: 'GET', url: '/dashboard', headers: { cookie: await devCookie() } });
    expect(response.statusCode).toBe(200);
  });
});

describe('GET /api/csrf', () => {
  it('is 401 without a session', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/csrf' });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ error: 'unauthorized' });
  });

  it('returns a token that authorizes POST /api/links', async () => {
    const cookie = await devCookie();
    const token = await fetchCsrfToken(app, cookie);
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);

    const response = await createLink(cookie, { 'x-csrf-token': token });
    expect(response.statusCode).toBe(201);
  });

  it('accepts the token in the JSON body field too', async () => {
    const cookie = await devCookie();
    const token = await fetchCsrfToken(app, cookie);
    const response = await createLink(cookie, {}, { _csrf: token });
    expect(response.statusCode).toBe(201);
  });
});

describe('CSRF guard on HTML forms', () => {
  it('rejects a logout form without _csrf with a 403 HTML page', async () => {
    const cookie = await devCookie();
    const response = await app.inject({
      method: 'POST',
      url: '/logout',
      headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      payload: '',
    });
    expect(response.statusCode).toBe(403);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.body).toContain('Request blocked');
    expect(response.body).not.toContain('"error":"csrf"');
    // The resolved state, not just the absence of the old one: signed-in shell.
    expect(response.body).toContain('Signed in as');
    expect(response.body).toContain('>dev</p>');
    expect(response.body).toContain('Open dashboard');
    expect(response.body).toContain('Sign out');
    expect(response.body).not.toContain('Sign in with GitHub');
  });

  it('hands the signed-in visitor a fresh token on the blocked page', async () => {
    const cookie = await devCookie();
    const blocked = await app.inject({
      method: 'POST',
      url: '/logout',
      headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      payload: '',
    });
    expect(blocked.statusCode).toBe(403);
    const token = /name="_csrf" value="([^"]+)"/.exec(blocked.body)?.[1];
    expect(token).toBeTruthy();

    const retry = await app.inject({
      method: 'POST',
      url: '/logout',
      headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      payload: `_csrf=${encodeURIComponent(token ?? '')}`,
    });
    expect(retry.statusCode).toBe(302);
    expect(retry.headers.location).toBe('/');
  });

  it('still renders the signed-out shell for an unknown session cookie', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/logout',
      headers: { cookie: 'repoint_session=unknown', 'content-type': 'application/x-www-form-urlencoded' },
      payload: '',
    });
    expect(response.statusCode).toBe(403);
    expect(response.body).toContain('Sign in with GitHub');
    expect(response.body).not.toContain('Open dashboard');
  });

  it('accepts the logout form with _csrf', async () => {
    const cookie = await devCookie();
    const token = await fetchCsrfToken(app, cookie);
    const response = await app.inject({
      method: 'POST',
      url: '/logout',
      headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      payload: `_csrf=${encodeURIComponent(token)}`,
    });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/');
  });

  it('hands the SPA its token through /api/me and accepts it on a mutation', async () => {
    const cookie = await devCookie();
    const me = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie } });
    const token = (me.json() as { csrfToken: string }).csrfToken;
    expect(token).toBe(await fetchCsrfToken(app, cookie));

    const response = await app.inject({
      method: 'POST',
      url: '/api/links',
      headers: { cookie, 'content-type': 'application/json', 'x-csrf-token': token },
      payload: { slug: 'csrf-demo', targetUrl: 'https://example.com/a' },
    });
    expect(response.statusCode).toBe(201);
  });
});
