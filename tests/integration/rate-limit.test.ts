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
    FREE_LINK_LIMIT: '100',
    FREE_REPOINT_LIMIT: '3',
  });
}

async function devCookie(instance: FastifyInstance = app): Promise<string> {
  const response = await instance.inject({ method: 'GET', url: '/dev-login' });
  expect(response.statusCode).toBe(302);
  const setCookie = response.headers['set-cookie'];
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  if (!raw) throw new Error('dev-login did not set a cookie');
  return raw.split(';')[0] ?? '';
}

function sessionCookieFor(userId: number): string {
  return `repoint_session=${createSession(db, userId, config.sessionSecret).token}`;
}

function insertUser(githubId: string, login: string): number {
  const row = db
    .prepare('INSERT INTO users (github_id, login) VALUES (?, ?) RETURNING id')
    .get(githubId, login) as { id: number };
  return row.id;
}

function createLink(cookie: string, token: string, slug: string) {
  return app.inject({
    method: 'POST',
    url: '/api/links',
    headers: { cookie, 'content-type': 'application/json', 'x-csrf-token': token },
    payload: { slug, targetUrl: `https://example.com/${slug}` },
  });
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-limit-'));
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

describe('link creation limit', () => {
  it('allows ten creates an hour for one account and 429s the eleventh', async () => {
    const cookie = await devCookie();
    const token = await fetchCsrfToken(app, cookie);

    for (let index = 1; index <= 10; index += 1) {
      const response = await createLink(cookie, token, `link-${index}`);
      expect(response.statusCode).toBe(201);
    }

    const eleventh = await createLink(cookie, token, 'link-11');
    expect(eleventh.statusCode).toBe(429);
    expect(eleventh.json()).toEqual({ error: 'rate_limited' });
    const retryAfter = Number(eleventh.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(3600);
  });

  it('counts attempts, so a duplicate slug still consumes the window', async () => {
    const cookie = await devCookie();
    const token = await fetchCsrfToken(app, cookie);

    expect((await createLink(cookie, token, 'same-slug')).statusCode).toBe(201);
    for (let index = 2; index <= 10; index += 1) {
      expect((await createLink(cookie, token, 'same-slug')).statusCode).toBe(409);
    }
    expect((await createLink(cookie, token, 'same-slug')).statusCode).toBe(429);
  });

  it('keeps a second account unthrottled when the first is exhausted', async () => {
    const cookie = await devCookie();
    const token = await fetchCsrfToken(app, cookie);
    for (let index = 1; index <= 10; index += 1) {
      expect((await createLink(cookie, token, `first-${index}`)).statusCode).toBe(201);
    }
    expect((await createLink(cookie, token, 'first-11')).statusCode).toBe(429);

    const otherCookie = sessionCookieFor(insertUser('u2', 'bob'));
    const otherToken = await fetchCsrfToken(app, otherCookie);
    expect((await createLink(otherCookie, otherToken, 'second-1')).statusCode).toBe(201);
  });

  it('never limits the redirect path', async () => {
    const cookie = await devCookie();
    const token = await fetchCsrfToken(app, cookie);
    expect((await createLink(cookie, token, 'hot-path')).statusCode).toBe(201);

    for (let index = 0; index < 50; index += 1) {
      const response = await app.inject({ method: 'GET', url: '/hot-path' });
      expect(response.statusCode).toBe(302);
      expect(response.headers.location).toBe('https://example.com/hot-path');
    }
  });
});

describe('auth attempt limit', () => {
  it('limits per forwarded address when TRUST_PROXY is on, without exposing the address', async () => {
    const proxied = await buildApp({ config: { ...config, trustProxy: true }, db });
    try {
      const attempt = (address: string) =>
        proxied.inject({
          method: 'GET',
          url: '/auth/github',
          headers: { 'x-forwarded-for': address },
        });

      for (let index = 1; index <= 30; index += 1) {
        expect((await attempt('203.0.113.7')).statusCode).toBe(302);
      }
      const limited = await attempt('203.0.113.7');
      expect(limited.statusCode).toBe(429);
      expect(limited.headers['content-type']).toContain('text/html');
      expect(limited.body).toContain('Too many sign-in attempts');
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);

      const serialized = `${limited.body} ${JSON.stringify(limited.headers)}`;
      expect(serialized).not.toContain('203.0.113.7');

      expect((await attempt('198.51.100.9')).statusCode).toBe(302);
    } finally {
      await proxied.close();
    }
  });

  it('does not trust X-Forwarded-For when TRUST_PROXY is off', async () => {
    const attempt = (address: string) =>
      app.inject({ method: 'GET', url: '/auth/github', headers: { 'x-forwarded-for': address } });

    // Rotating the header cannot escape the bucket: the key is the socket peer.
    for (let index = 1; index <= 30; index += 1) {
      expect((await attempt(`203.0.113.${index}`)).statusCode).toBe(302);
    }
    expect((await attempt('198.51.100.9')).statusCode).toBe(429);
  });
});
