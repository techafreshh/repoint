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

const NO_STORE = 'no-store, no-cache, must-revalidate, max-age=0, private';

let dir: string;
let db: Db;
let app: FastifyInstance;
let baseUrl: string;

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

async function devLogin(): Promise<string> {
  const response = await fetch(`${baseUrl}/dev-login`, { redirect: 'manual' });
  expect(response.status).toBe(302);
  const raw = response.headers.getSetCookie()[0];
  if (!raw) throw new Error('dev-login did not set a cookie');
  return raw.split(';')[0] ?? '';
}

async function csrfToken(cookie: string): Promise<string> {
  const response = await fetch(`${baseUrl}/api/csrf`, { headers: { cookie } });
  expect(response.status).toBe(200);
  return ((await response.json()) as { csrfToken: string }).csrfToken;
}

async function createWalk(cookie: string): Promise<Response> {
  return fetch(`${baseUrl}/api/links`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json', 'x-csrf-token': await csrfToken(cookie) },
    body: JSON.stringify({ slug: 'walk', targetUrl: 'https://example.com/a' }),
    redirect: 'manual',
  });
}

function directives(header: string | null): Record<string, string> {
  if (!header) throw new Error('missing content-security-policy header');
  return Object.fromEntries(
    header
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [name, ...values] = part.split(/\s+/);
        return [name, values.join(' ')];
      }),
  );
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-http-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  app = await buildApp({
    config: testConfig(join(dir, 'test.db')),
    db,
    checkTarget: async () => ({ status: 'ok', detail: 'reachable' }),
  });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address();
  if (address === null || typeof address === 'string') throw new Error('expected a TCP address');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterEach(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

// The issue's acceptance matrix, exercised over a real socket instead of inject:
// this is the transport, cookie and HEAD behavior the runtime probes speak.
describe('walking skeleton over HTTP', () => {
  it('serves /healthz with ok and db ok', async () => {
    const response = await fetch(`${baseUrl}/healthz`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { ok: boolean; db: string; version: string; uptime: number };
    expect(body).toMatchObject({ ok: true, db: 'ok', version: '0.1.0' });
    expect(typeof body.uptime).toBe('number');
  });

  it('answers HEAD /healthz with 200, a JSON content type and no body', async () => {
    const response = await fetch(`${baseUrl}/healthz`, { method: 'HEAD' });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(await response.text()).toBe('');
  });

  it('sets an HttpOnly SameSite=Lax dev session and redirects to /dashboard', async () => {
    const response = await fetch(`${baseUrl}/dev-login`, { redirect: 'manual' });
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/dashboard');
    const raw = response.headers.getSetCookie()[0] ?? '';
    expect(raw).toContain('repoint_session=');
    expect(raw).toContain('HttpOnly');
    expect(raw).toContain('SameSite=Lax');
  });

  it('creates a link with target version 1 through the JSON API', async () => {
    const cookie = await devLogin();
    const response = await createWalk(cookie);
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      slug: 'walk',
      shortUrl: 'http://localhost:3000/walk',
      activeTarget: { version: 1, url: 'https://example.com/a' },
      repointsRemaining: 3,
    });
  });

  it('302s GET /walk to the active target with the exact no-store headers', async () => {
    await createWalk(await devLogin());
    const response = await fetch(`${baseUrl}/walk`, { redirect: 'manual' });
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('https://example.com/a');
    expect(response.headers.get('cache-control')).toBe(NO_STORE);
    expect(response.headers.get('pragma')).toBe('no-cache');
    expect(response.headers.get('expires')).toBe('0');
  });

  it('302s HEAD /walk with the same headers and an empty body', async () => {
    await createWalk(await devLogin());
    const response = await fetch(`${baseUrl}/walk`, { method: 'HEAD', redirect: 'manual' });
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('https://example.com/a');
    expect(response.headers.get('cache-control')).toBe(NO_STORE);
    expect(response.headers.get('pragma')).toBe('no-cache');
    expect(response.headers.get('expires')).toBe('0');
    expect(await response.text()).toBe('');
  });

  it('keeps a non-ASCII target redirectable by storing its serialized form', async () => {
    const cookie = await devLogin();
    const created = await fetch(`${baseUrl}/api/links`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json', 'x-csrf-token': await csrfToken(cookie) },
      body: JSON.stringify({ slug: 'emoji', targetUrl: 'https://example.com/😀' }),
      redirect: 'manual',
    });
    expect(created.status).toBe(201);
    const body = (await created.json()) as { activeTarget: { version: number; url: string } };
    expect(body.activeTarget).toEqual({ version: 1, url: 'https://example.com/%F0%9F%98%80' });

    const response = await fetch(`${baseUrl}/emoji`, { redirect: 'manual' });
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('https://example.com/%F0%9F%98%80');
    expect(response.headers.get('cache-control')).toBe(NO_STORE);
  });

  it('404s an unknown slug', async () => {
    const response = await fetch(`${baseUrl}/missing`, { redirect: 'manual' });
    expect(response.status).toBe(404);
  });
});

describe('security headers', () => {
  it('sends nosniff and a strict referrer policy on /healthz', async () => {
    const response = await fetch(`${baseUrl}/healthz`);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  });

  it('sends the same-origin CSP on pages, JSON, redirects, 404s and static assets', async () => {
    await createWalk(await devLogin());
    const responses = [
      await fetch(`${baseUrl}/`),
      await fetch(`${baseUrl}/healthz`),
      await fetch(`${baseUrl}/walk`, { redirect: 'manual' }),
      await fetch(`${baseUrl}/missing`, { redirect: 'manual' }),
      await fetch(`${baseUrl}/static/js/theme.js`),
    ];

    for (const response of responses) {
      const raw = response.headers.get('content-security-policy');
      const policy = directives(raw);
      expect(policy['default-src']).toBe("'self'");
      expect(policy['script-src']).toBe("'self'");
      expect(policy['style-src']).toBe("'self'");
      expect(policy['form-action']).toBe("'self'");
      expect(policy['object-src']).toBe("'none'");
      expect(policy['base-uri']).toBe("'none'");
      expect(policy['frame-ancestors']).toBe("'none'");
      expect(raw).not.toMatch(/unsafe-inline|unsafe-eval/);
      expect(raw).not.toContain('*');
    }
  });

  it('renders no inline scripts', async () => {
    const cookie = await devLogin();
    const pages: { path: string; headers: Record<string, string> }[] = [
      { path: '/', headers: {} },
      { path: '/dashboard', headers: { cookie } },
      { path: '/missing', headers: {} },
    ];

    for (const page of pages) {
      const response = await fetch(`${baseUrl}${page.path}`, { headers: page.headers });
      const body = await response.text();
      expect(body).toContain('/static/js/theme.js');
      expect(body).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
    }
  });
});
