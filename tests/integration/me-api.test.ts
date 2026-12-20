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

let dir: string;
let db: Db;
let app: FastifyInstance;
let config: Config;

function testConfig(databasePath: string, extra: NodeJS.ProcessEnv = {}): Config {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: databasePath,
    BASE_URL: 'http://localhost:3000',
    SESSION_SECRET: randomBytes(32).toString('hex'),
    IP_HASH_SECRET: randomBytes(32).toString('hex'),
    DEV_AUTH: '1',
    ...extra,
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

function getMe(cookie?: string) {
  return app.inject({ method: 'GET', url: '/api/me', headers: cookie ? { cookie } : {} });
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-me-'));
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

describe('GET /api/me', () => {
  it('answers a signed-out caller with null identity but the shell flags', async () => {
    const response = await getMe();
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.json()).toEqual({
      user: null,
      csrfToken: null,
      devAuth: true,
      oauthConfigured: false,
    });
  });

  it('answers a signed-in caller with identity and the session CSRF token', async () => {
    const cookie = await devCookie();
    const me = await getMe(cookie);
    expect(me.statusCode).toBe(200);
    const body = me.json();
    expect(body.user).toMatchObject({ id: expect.any(Number), login: 'dev' });
    expect(typeof body.csrfToken).toBe('string');

    // Same session, same token as the dedicated CSRF endpoint.
    const csrf = await app.inject({ method: 'GET', url: '/api/csrf', headers: { cookie } });
    expect(csrf.json()).toEqual({ csrfToken: body.csrfToken });
  });

  it('reports whether GitHub sign-in is configured', async () => {
    const oauthConfig = testConfig(join(dir, 'test.db'), {
      GITHUB_CLIENT_ID: 'client',
      GITHUB_CLIENT_SECRET: 'secret',
    });
    const oauthApp = await buildApp({
      config: oauthConfig,
      db,
      checkTarget: async () => ({ status: 'ok', detail: 'reachable' }),
    });
    try {
      const response = await oauthApp.inject({ method: 'GET', url: '/api/me' });
      expect(response.json().oauthConfigured).toBe(true);
    } finally {
      await oauthApp.close();
    }
  });

  it('never leaks the session token or the raw secret', async () => {
    const cookie = await devCookie();
    const body = (await getMe(cookie)).body;
    expect(body).not.toContain(cookie.split('=')[1]);
    expect(body).not.toContain(config.sessionSecret);
  });
});
