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
import { SESSION_MUTATION_LIMIT } from '../../src/security/rate-limit.js';
import { fetchCsrfToken } from '../helpers/csrf.js';

type InjectResponse = Awaited<ReturnType<FastifyInstance['inject']>>;

let dir: string;
let db: Db;
let app: FastifyInstance;
let config: Config;

function testConfig(): Config {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: join(dir, 'test.db'),
    BASE_URL: 'http://localhost:3000',
    SESSION_SECRET: randomBytes(32).toString('hex'),
    GITHUB_CLIENT_ID: 'client-id',
    GITHUB_CLIENT_SECRET: 'client-secret',
    DEV_AUTH: '1',
  });
}

function setCookies(response: InjectResponse): string[] {
  const raw = response.headers['set-cookie'];
  if (raw === undefined) return [];
  return Array.isArray(raw) ? raw : [String(raw)];
}

function cookiePair(cookies: string[], name: string): string | undefined {
  return cookies.find((cookie) => cookie.startsWith(`${name}=`))?.split(';')[0];
}

async function devLogin(presented?: string): Promise<string> {
  const response = await app.inject({
    method: 'GET',
    url: '/dev-login',
    headers: presented ? { cookie: presented } : {},
  });
  const cookie = cookiePair(setCookies(response), 'repoint_session');
  if (!cookie) throw new Error('/dev-login did not set a session cookie');
  return cookie;
}

function insertUser(githubId = 'u1', login = 'alice'): number {
  const row = db
    .prepare('INSERT INTO users (github_id, login) VALUES (?, ?) RETURNING id')
    .get(githubId, login) as { id: number };
  return row.id;
}

function sessionCookieFor(userId: number): string {
  return `repoint_session=${createSession(db, userId, config.sessionSecret).token}`;
}

function sessionIds(): string[] {
  return (db.prepare('SELECT id FROM sessions ORDER BY created_at, id').all() as Array<{ id: string }>).map(
    (row) => row.id,
  );
}

function userIdFor(login: string): number {
  return (db.prepare('SELECT id FROM users WHERE login = ?').get(login) as { id: number }).id;
}

function countSessions(): number {
  return (db.prepare('SELECT COUNT(*) AS count FROM sessions').get() as { count: number }).count;
}

function revoke(cookie: string, id: string, csrf?: string): Promise<InjectResponse> {
  return app.inject({
    method: 'POST',
    url: `/api/account/sessions/${id}/revoke`,
    headers: { cookie, ...(csrf === undefined ? {} : { 'x-csrf-token': csrf }) },
  });
}

function revokeOthers(cookie: string, csrf?: string): Promise<InjectResponse> {
  return app.inject({
    method: 'POST',
    url: '/api/account/sessions/revoke-others',
    headers: { cookie, ...(csrf === undefined ? {} : { 'x-csrf-token': csrf }) },
  });
}

function sessionsApi(cookie: string): Promise<InjectResponse> {
  return app.inject({ method: 'GET', url: '/api/account/sessions', headers: { cookie } });
}

function dashboard(cookie: string): Promise<InjectResponse> {
  return app.inject({ method: 'GET', url: '/dashboard', headers: { cookie } });
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-account-sessions-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  config = testConfig();
  app = await buildApp({ config, db });
});

afterEach(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('session rotation on sign-in', () => {
  it('re-login through /dev-login replaces the presented session and kills the old cookie', async () => {
    const first = await devLogin();
    expect(countSessions()).toBe(1);

    const second = await devLogin(first);
    expect(second).not.toBe(first);
    expect(countSessions()).toBe(1);

    const oldCookie = await dashboard(first);
    expect(oldCookie.statusCode).toBe(302);
    expect(oldCookie.headers.location).toBe('/login');
    expect((await dashboard(second)).statusCode).toBe(200);
  });

  it('a cookieless login is a second device and leaves the first session alive', async () => {
    const first = await devLogin();
    const second = await devLogin();

    expect(second).not.toBe(first);
    expect(countSessions()).toBe(2);
    expect((await dashboard(first)).statusCode).toBe(200);
    expect((await dashboard(second)).statusCode).toBe(200);
  });
});

describe('GET /api/account/sessions', () => {
  it('redirects the signed-out document route to /login', async () => {
    const response = await app.inject({ method: 'GET', url: '/account/sessions' });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/login');
  });

  it('lists every live session once, marks exactly the current one and is not cached', async () => {
    const current = await devLogin();
    sessionCookieFor(userIdFor('dev'));

    const response = await sessionsApi(current);
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const body = response.json();
    expect(body.count).toBe(2);
    expect(body.otherCount).toBe(1);
    expect(body.items.filter((item: { current: boolean }) => item.current)).toHaveLength(1);
    expect(body.items[0]).toMatchObject({
      id: expect.stringMatching(/^[0-9a-f]{64}$/),
      createdAt: expect.any(String),
      lastActiveAt: expect.any(String),
      expiresAt: expect.any(String),
    });
  });

  it('is 401 without a session', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/account/sessions' })).statusCode).toBe(401);
  });
});

describe('POST /api/account/sessions/:id/revoke', () => {
  it('revokes another session while the current one keeps working', async () => {
    const current = await devLogin();
    const userId = userIdFor('dev');
    const before = sessionIds();
    const otherCookie = sessionCookieFor(userId);
    const otherId = sessionIds().find((id) => !before.includes(id));
    expect(otherId).toBeDefined();

    const response = await revoke(current, otherId!, await fetchCsrfToken(app, current));
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ revoked: true, current: false });

    const revoked = await dashboard(otherCookie);
    expect(revoked.statusCode).toBe(302);
    expect(revoked.headers.location).toBe('/login');
    expect((await dashboard(current)).statusCode).toBe(200);
  });

  it('revoking the current session signs out and clears the cookie', async () => {
    const current = await devLogin();
    const currentId = sessionIds()[0]!;

    const response = await revoke(current, currentId, await fetchCsrfToken(app, current));
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ revoked: true, current: true });
    expect(cookiePair(setCookies(response), 'repoint_session')).toBe('repoint_session=');
    expect(countSessions()).toBe(0);
    expect((await dashboard(current)).statusCode).toBe(302);
  });

  it('cannot revoke a session owned by another account', async () => {
    const current = await devLogin();
    insertUser('other', 'bob');
    const bobCookie = sessionCookieFor(userIdFor('bob'));
    const bobId = sessionIds().find((id) => {
      const row = db.prepare('SELECT user_id AS userId FROM sessions WHERE id = ?').get(id) as {
        userId: number;
      };
      return row.userId === userIdFor('bob');
    })!;

    const response = await revoke(current, bobId, await fetchCsrfToken(app, current));
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found' });
    expect((await dashboard(bobCookie)).statusCode).toBe(200);
  });

  it('treats an invalid or unknown id as missing', async () => {
    const current = await devLogin();
    const csrf = await fetchCsrfToken(app, current);

    expect((await revoke(current, 'not-a-session-id', csrf)).statusCode).toBe(404);
    expect((await revoke(current, 'f'.repeat(64), csrf)).statusCode).toBe(404);
    expect(countSessions()).toBe(1);
  });

  it('rejects a POST without the CSRF token', async () => {
    const current = await devLogin();
    expect((await revoke(current, sessionIds()[0]!)).statusCode).toBe(403);
    expect(countSessions()).toBe(1);
  });

  it('deletes an expired row for the account when the list is read', async () => {
    const current = await devLogin();
    const expiredId = 'e'.repeat(64);
    db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)').run(
      expiredId,
      userIdFor('dev'),
      new Date(Date.now() - 60_000).toISOString(),
    );

    const response = await sessionsApi(current);
    expect(response.statusCode).toBe(200);
    expect(response.body).not.toContain(expiredId);
    expect(db.prepare('SELECT id FROM sessions WHERE id = ?').get(expiredId)).toBeUndefined();
  });
});

describe('POST /api/account/sessions/revoke-others', () => {
  it('revokes every other session and reports how many', async () => {
    const current = await devLogin();
    const userId = userIdFor('dev');
    const otherCookies = [sessionCookieFor(userId), sessionCookieFor(userId)];
    expect(countSessions()).toBe(3);

    const response = await revokeOthers(current, await fetchCsrfToken(app, current));
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ revoked: 2 });
    expect(countSessions()).toBe(1);
    for (const cookie of otherCookies) expect((await dashboard(cookie)).statusCode).toBe(302);
    expect((await dashboard(current)).statusCode).toBe(200);
  });

  it('reports zero when there is nothing else to revoke', async () => {
    const current = await devLogin();
    const response = await revokeOthers(current, await fetchCsrfToken(app, current));
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ revoked: 0 });
  });
});

describe('session mutation rate limit', () => {
  it('limits signed-in revoke-others per account and lets another account through', async () => {
    const current = await devLogin();
    const csrf = await fetchCsrfToken(app, current);

    for (let attempt = 1; attempt <= SESSION_MUTATION_LIMIT; attempt += 1) {
      expect((await revokeOthers(current, csrf)).statusCode).toBe(200);
    }
    const limited = await revokeOthers(current, csrf);
    expect(limited.statusCode).toBe(429);
    expect(limited.headers['content-type']).toContain('application/json');
    expect(limited.headers['cache-control']).toBe('no-store');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect(limited.json()).toEqual({ error: 'rate_limited' });

    const bobCookie = sessionCookieFor(insertUser('u2', 'bob'));
    expect((await revokeOthers(bobCookie, await fetchCsrfToken(app, bobCookie))).statusCode).toBe(200);
  });

  it('counts requests the CSRF guard rejects against the mutation budget', async () => {
    const current = await devLogin();

    for (let attempt = 1; attempt <= SESSION_MUTATION_LIMIT; attempt += 1) {
      expect((await revoke(current, 'f'.repeat(64))).statusCode).toBe(403);
    }
    const limited = await revoke(current, 'f'.repeat(64), await fetchCsrfToken(app, current));
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toEqual({ error: 'rate_limited' });
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('limits anonymous attempts per address without touching the login throttle', async () => {
    const anonymous = () => app.inject({ method: 'POST', url: '/api/account/sessions/revoke-others' });

    for (let attempt = 1; attempt <= SESSION_MUTATION_LIMIT; attempt += 1) {
      expect((await anonymous()).statusCode).toBe(401);
    }
    const limited = await anonymous();
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toEqual({ error: 'rate_limited' });

    // The sign-in throttle is a separate bucket.
    expect((await app.inject({ method: 'GET', url: '/auth/github' })).statusCode).toBe(302);

    // A signed-in caller is keyed by account, not by the exhausted address.
    const current = await devLogin();
    expect((await revokeOthers(current, await fetchCsrfToken(app, current))).statusCode).toBe(200);
  });

  it('limits anonymous :id revokes per address', async () => {
    const anonymous = () =>
      app.inject({ method: 'POST', url: `/api/account/sessions/${'a'.repeat(64)}/revoke` });

    for (let attempt = 1; attempt <= SESSION_MUTATION_LIMIT; attempt += 1) {
      expect((await anonymous()).statusCode).toBe(401);
    }
    const limited = await anonymous();
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toEqual({ error: 'rate_limited' });
  });

  it('keys anonymous attempts by forwarded address when TRUST_PROXY is on, without exposing the address', async () => {
    const proxied = await buildApp({ config: { ...config, trustProxy: true }, db });
    try {
      const attempt = (address: string) =>
        proxied.inject({
          method: 'POST',
          url: '/api/account/sessions/revoke-others',
          headers: { 'x-forwarded-for': address },
        });

      for (let index = 1; index <= SESSION_MUTATION_LIMIT; index += 1) {
        expect((await attempt('203.0.113.7')).statusCode).toBe(401);
      }
      const limited = await attempt('203.0.113.7');
      expect(limited.statusCode).toBe(429);
      const serialized = `${limited.body} ${JSON.stringify(limited.headers)}`;
      expect(serialized).not.toContain('203.0.113.7');

      expect((await attempt('198.51.100.9')).statusCode).toBe(401);
    } finally {
      await proxied.close();
    }
  });

  it('does not revoke when the request is rate limited', async () => {
    const current = await devLogin();
    const userId = userIdFor('dev');
    const before = sessionIds();
    const otherCookie = sessionCookieFor(userId);
    const otherId = sessionIds().find((id) => !before.includes(id))!;
    const csrf = await fetchCsrfToken(app, current);

    for (let attempt = 1; attempt <= SESSION_MUTATION_LIMIT; attempt += 1) {
      expect((await revoke(current, 'f'.repeat(64), csrf)).statusCode).toBe(404);
    }
    const limited = await revoke(current, otherId, csrf);
    expect(limited.statusCode).toBe(429);
    expect((await dashboard(otherCookie)).statusCode).toBe(200);
    expect(sessionIds()).toContain(otherId);
  });
});
