import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createSession, SESSION_TTL_MS } from '../../src/auth/session.js';
import { loadConfig, type Config } from '../../src/config.js';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';
import { fetchCsrfToken } from '../helpers/csrf.js';

type InjectResponse = Awaited<ReturnType<FastifyInstance['inject']>>;

let dir: string;
let db: Db;
let app: FastifyInstance;
let config: Config;

function testConfig(overrides: Record<string, string> = {}): Config {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: join(dir, 'test.db'),
    BASE_URL: 'http://localhost:3000',
    SESSION_SECRET: randomBytes(32).toString('hex'),
    GITHUB_CLIENT_ID: 'client-id',
    GITHUB_CLIENT_SECRET: 'client-secret',
    DEV_AUTH: '1',
    FREE_REPOINT_LIMIT: '3',
    ...overrides,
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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function mockGithub(options: { token?: () => Response; user?: () => Response } = {}): void {
  vi.stubGlobal('fetch', async (input: string | URL | Request) => {
    const url = String(input);
    if (url === 'https://github.com/login/oauth/access_token') {
      return options.token ? options.token() : json({ access_token: 'gho_test' });
    }
    if (url === 'https://api.github.com/user') {
      return options.user
        ? options.user()
        : json({ id: 42, login: 'octocat', name: 'Mona Lisa', avatar_url: 'https://avatars.example/42' });
    }
    throw new Error(`unexpected fetch ${url}`);
  });
}

function insertUser(githubId = 'u1', login = 'alice'): number {
  const row = db.prepare('INSERT INTO users (github_id, login) VALUES (?, ?) RETURNING id').get(githubId, login) as {
    id: number;
  };
  return row.id;
}

function sessionCookieFor(userId: number, now = Date.now()): string {
  return `repoint_session=${createSession(db, userId, config.sessionSecret, now).token}`;
}

async function startOauth(): Promise<{ stateCookie: string; state: string }> {
  const response = await app.inject({ method: 'GET', url: '/auth/github' });
  expect(response.statusCode).toBe(302);
  const pair = cookiePair(setCookies(response), 'repoint_oauth_state');
  if (!pair) throw new Error('/auth/github did not set a state cookie');
  return { stateCookie: pair, state: pair.slice(pair.indexOf('=') + 1) };
}

async function callback(options: { state?: string; code?: string; cookie?: string }): Promise<InjectResponse> {
  const query = new URLSearchParams();
  if (options.code !== undefined) query.set('code', options.code);
  if (options.state !== undefined) query.set('state', options.state);
  const headers: Record<string, string> = {};
  if (options.cookie) headers.cookie = options.cookie;
  return app.inject({ method: 'GET', url: `/auth/github/callback?${query.toString()}`, headers });
}

function count(table: 'users' | 'sessions'): number {
  return (db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count;
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-auth-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  config = testConfig();
  app = await buildApp({ config, db });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('GET /login', () => {
  it('serves the SPA document for the login screen', async () => {
    const response = await app.inject({ method: 'GET', url: '/login' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toContain('<div id="root"');
    // The bundle and the pre-paint theme bootstrap are the only scripts.
    expect(response.body).toMatch(/type="module"[^>]*src="\/static\/spa\/assets\/[^"]+\.js"/);
    expect(response.body).toContain('src="/static/js/theme.js"');
    // No server-rendered card and no inline script: the CSP forbids it.
    expect(response.body).not.toContain('Sign in with GitHub');
    expect(response.body).not.toMatch(/<script(?![^>]*src=)[^>]*>/);
  });

  it('reports an unconfigured OAuth app through the SPA bootstrap instead of the document', async () => {
    const disabled = await buildApp({
      config: { ...config, githubClientId: '', githubClientSecret: '' },
      db,
    });
    const response = await disabled.inject({ method: 'GET', url: '/api/me' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ oauthConfigured: false });
    await disabled.close();
  });

  it('sends an existing session to the dashboard and re-issues the cookie', async () => {
    const cookie = sessionCookieFor(insertUser());
    const response = await app.inject({ method: 'GET', url: '/login', headers: { cookie } });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/dashboard');
    expect(cookiePair(setCookies(response), 'repoint_session')).toBe(cookie);
  });
});

describe('GET /auth/github', () => {
  it('redirects to GitHub with the literal scope and a short-lived state cookie', async () => {
    const response = await app.inject({ method: 'GET', url: '/auth/github' });
    expect(response.statusCode).toBe(302);

    const location = String(response.headers.location);
    expect(location.startsWith('https://github.com/login/oauth/authorize')).toBe(true);
    expect(location).toContain('scope=read:user');
    const parsed = new URL(location);
    expect(parsed.searchParams.get('redirect_uri')).toBe('http://localhost:3000/auth/github/callback');
    expect(parsed.searchParams.get('client_id')).toBe('client-id');
    expect(parsed.searchParams.get('state')).toBeTruthy();

    const stateCookie = setCookies(response).find((cookie) => cookie.startsWith('repoint_oauth_state='));
    expect(stateCookie).toBeDefined();
    expect(stateCookie).toMatch(/HttpOnly/i);
    expect(stateCookie).toMatch(/SameSite=Lax/i);
    expect(stateCookie).toMatch(/Path=\/auth\/github/i);
    expect(stateCookie).toMatch(/Max-Age=600/i);
  });

  it('still redirects when OAuth is unconfigured so the login page owns the disabled state', async () => {
    const unconfigured = await buildApp({
      config: { ...config, githubClientId: '', githubClientSecret: '' },
      db,
    });
    const response = await unconfigured.inject({ method: 'GET', url: '/auth/github' });
    expect(response.statusCode).toBe(302);
    expect(String(response.headers.location)).toContain('https://github.com/login/oauth/authorize');
    await unconfigured.close();
  });
});

/** The boot state the SPA login card reads from its meta tag. */
function spaLoginError(response: InjectResponse): string | null {
  const match = /<meta name="repoint-state" content="([^"]*)" \/>/.exec(response.body);
  if (!match?.[1]) return null;
  const state = JSON.parse(match[1].replace(/&quot;/g, '"')) as { loginError?: string };
  return state.loginError ?? null;
}

describe('GET /auth/github/callback', () => {
  it('rejects a missing state cookie with 400', async () => {
    const response = await callback({ code: 'x', state: 'y' });
    expect(response.statusCode).toBe(400);
    expect(spaLoginError(response)).toBe('state');
    expect(count('sessions')).toBe(0);
  });

  it('rejects a mismatched state with 400', async () => {
    const { stateCookie } = await startOauth();
    const response = await callback({ code: 'x', state: 'not-the-state', cookie: stateCookie });
    expect(response.statusCode).toBe(400);
    expect(spaLoginError(response)).toBe('state');
  });

  it('rejects a matching state without a code with 400', async () => {
    const { stateCookie, state } = await startOauth();
    const response = await callback({ state, cookie: stateCookie });
    expect(response.statusCode).toBe(400);
  });

  it('clears the state cookie on every callback outcome', async () => {
    const response = await callback({ code: 'x', state: 'y' });
    expect(setCookies(response).some((cookie) => cookie.startsWith('repoint_oauth_state=;'))).toBe(true);
  });

  it('signs in through a mocked exchange and redirects to the dashboard', async () => {
    mockGithub();
    const { stateCookie, state } = await startOauth();

    const response = await callback({ code: 'the-code', state, cookie: stateCookie });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/dashboard');

    const session = setCookies(response).find((cookie) => cookie.startsWith('repoint_session='));
    expect(session).toBeDefined();
    expect(session).toMatch(/HttpOnly/i);
    expect(session).toMatch(/SameSite=Lax/i);

    const user = db
      .prepare("SELECT login, name, avatar_url AS avatarUrl FROM users WHERE github_id = '42'")
      .get() as { login: string; name: string; avatarUrl: string };
    expect(user).toEqual({
      login: 'octocat',
      name: 'Mona Lisa',
      avatarUrl: 'https://avatars.example/42',
    });
    expect(count('sessions')).toBe(1);

    const dashboard = await app.inject({
      method: 'GET',
      url: '/dashboard',
      headers: { cookie: session!.split(';')[0]! },
    });
    expect(dashboard.statusCode).toBe(200);
  });

  it('upserts an existing GitHub account instead of duplicating it', async () => {
    mockGithub();
    let started = await startOauth();
    expect((await callback({ code: 'c1', state: started.state, cookie: started.stateCookie })).statusCode).toBe(302);

    mockGithub({ user: () => json({ id: 42, login: 'renamed', name: null, avatar_url: null }) });
    started = await startOauth();
    expect((await callback({ code: 'c2', state: started.state, cookie: started.stateCookie })).statusCode).toBe(302);

    const rows = db.prepare("SELECT login FROM users WHERE github_id = '42'").all();
    expect(rows).toEqual([{ login: 'renamed' }]);
  });

  it('rotates the presented session on re-login instead of leaving the old cookie valid', async () => {
    mockGithub();
    let started = await startOauth();
    const first = await callback({ code: 'c1', state: started.state, cookie: started.stateCookie });
    const firstCookie = cookiePair(setCookies(first), 'repoint_session')!;
    expect(count('sessions')).toBe(1);

    started = await startOauth();
    const second = await callback({
      code: 'c2',
      state: started.state,
      cookie: `${firstCookie}; ${started.stateCookie}`,
    });
    const secondCookie = cookiePair(setCookies(second), 'repoint_session')!;
    expect(secondCookie).not.toBe(firstCookie);
    expect(count('sessions')).toBe(1);

    const old = await app.inject({ method: 'GET', url: '/dashboard', headers: { cookie: firstCookie } });
    expect(old.statusCode).toBe(302);
    expect(old.headers.location).toBe('/login');
    const fresh = await app.inject({
      method: 'GET',
      url: '/dashboard',
      headers: { cookie: secondCookie },
    });
    expect(fresh.statusCode).toBe(200);
  });

  it('leaves another device signed in when the callback carries no session cookie', async () => {
    mockGithub();
    let started = await startOauth();
    const first = await callback({ code: 'c1', state: started.state, cookie: started.stateCookie });
    const firstCookie = cookiePair(setCookies(first), 'repoint_session')!;

    started = await startOauth();
    await callback({ code: 'c2', state: started.state, cookie: started.stateCookie });

    expect(count('sessions')).toBe(2);
    const stillIn = await app.inject({
      method: 'GET',
      url: '/dashboard',
      headers: { cookie: firstCookie },
    });
    expect(stillIn.statusCode).toBe(200);
  });

  it('returns 502 and creates nothing when the token exchange fails', async () => {
    mockGithub({ token: () => json({ error: 'bad_verification_code' }, 401) });
    const { stateCookie, state } = await startOauth();
    const response = await callback({ code: 'x', state, cookie: stateCookie });
    expect(response.statusCode).toBe(502);
    expect(spaLoginError(response)).toBe('exchange');
    expect(count('users')).toBe(0);
    expect(count('sessions')).toBe(0);
  });

  it('returns 502 and creates nothing when the profile fetch fails', async () => {
    mockGithub({ user: () => json({ message: 'Bad credentials' }, 401) });
    const { stateCookie, state } = await startOauth();
    const response = await callback({ code: 'x', state, cookie: stateCookie });
    expect(response.statusCode).toBe(502);
    expect(count('users')).toBe(0);
    expect(count('sessions')).toBe(0);
  });

  it('returns 503 when the state is valid but OAuth is unconfigured', async () => {
    const unconfigured = await buildApp({
      config: { ...config, githubClientId: '', githubClientSecret: '' },
      db,
    });
    const started = await unconfigured.inject({ method: 'GET', url: '/auth/github' });
    const pair = cookiePair(setCookies(started), 'repoint_oauth_state')!;
    const state = pair.slice(pair.indexOf('=') + 1);
    const response = await unconfigured.inject({
      method: 'GET',
      url: `/auth/github/callback?code=x&state=${encodeURIComponent(state)}`,
      headers: { cookie: pair },
    });
    expect(response.statusCode).toBe(503);
    await unconfigured.close();
  });
});

describe('POST /logout', () => {
  it('deletes the session row, clears the cookie and signs the old cookie out', async () => {
    const login = await app.inject({ method: 'GET', url: '/dev-login' });
    const cookie = cookiePair(setCookies(login), 'repoint_session')!;
    expect(cookie).toMatch(/^repoint_session=.+/);
    expect(count('sessions')).toBe(1);

    const logout = await app.inject({
      method: 'POST',
      url: '/logout',
      headers: { cookie, 'x-csrf-token': await fetchCsrfToken(app, cookie) },
    });
    expect(logout.statusCode).toBe(302);
    expect(logout.headers.location).toBe('/');
    expect(cookiePair(setCookies(logout), 'repoint_session')).toBe('repoint_session=');
    expect(count('sessions')).toBe(0);

    const after = await app.inject({ method: 'GET', url: '/dashboard', headers: { cookie } });
    expect(after.statusCode).toBe(302);
    expect(after.headers.location).toBe('/login');
  });

  it('is idempotent without a session', async () => {
    const response = await app.inject({ method: 'POST', url: '/logout' });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/');
  });

  it('accepts the urlencoded body an HTML form submits', async () => {
    const login = await app.inject({ method: 'GET', url: '/dev-login' });
    const cookie = cookiePair(setCookies(login), 'repoint_session')!;
    const response = await app.inject({
      method: 'POST',
      url: '/logout',
      headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      payload: `_csrf=${encodeURIComponent(await fetchCsrfToken(app, cookie))}`,
    });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/');
    expect(count('sessions')).toBe(0);
  });
});

describe('session expiry', () => {
  it('treats an expired session as signed out', async () => {
    const cookie = sessionCookieFor(insertUser(), Date.now() - SESSION_TTL_MS - 1_000);
    const response = await app.inject({ method: 'GET', url: '/dashboard', headers: { cookie } });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/login');
    // Presenting the dead cookie removes its row instead of waiting for a sweep.
    expect(count('sessions')).toBe(0);
  });

  it('deletes only the presented expired session and leaves a live one alone', async () => {
    const userId = insertUser();
    const expiredCookie = sessionCookieFor(userId, Date.now() - SESSION_TTL_MS - 1_000);
    const liveCookie = sessionCookieFor(userId);
    const before = db.prepare('SELECT id, expires_at AS expiresAt FROM sessions ORDER BY expires_at').all() as Array<{
      id: string;
      expiresAt: string;
    }>;
    expect(before).toHaveLength(2);
    const liveId = before[1]?.id;
    expect(liveId).toBeDefined();

    const expired = await app.inject({ method: 'GET', url: '/dashboard', headers: { cookie: expiredCookie } });
    expect(expired.statusCode).toBe(302);
    expect((db.prepare('SELECT id FROM sessions').all() as Array<{ id: string }>).map((row) => row.id)).toEqual([
      liveId,
    ]);

    const live = await app.inject({ method: 'GET', url: '/dashboard', headers: { cookie: liveCookie } });
    expect(live.statusCode).toBe(200);
  });

  it('extends a near-expiry session on an authenticated request and re-issues the cookie', async () => {
    const cookie = sessionCookieFor(insertUser(), Date.now() - (SESSION_TTL_MS - 60_000));
    const before = db.prepare('SELECT expires_at AS expiresAt FROM sessions').get() as { expiresAt: string };

    const response = await app.inject({ method: 'GET', url: '/dashboard', headers: { cookie } });
    expect(response.statusCode).toBe(200);
    expect(cookiePair(setCookies(response), 'repoint_session')).toBe(cookie);

    const after = db.prepare('SELECT expires_at AS expiresAt FROM sessions').get() as { expiresAt: string };
    expect(after.expiresAt > before.expiresAt).toBe(true);
    expect(new Date(after.expiresAt).getTime()).toBeGreaterThan(Date.now() + SESSION_TTL_MS - 5_000);
  });
});
