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
import { renderQrPng, renderQrSvg } from '../../src/links/qr.js';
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

function userCookie(githubId: string, login: string): string {
  const row = db
    .prepare('INSERT INTO users (github_id, login) VALUES (?, ?) RETURNING id')
    .get(githubId, login) as { id: number };
  return `repoint_session=${createSession(db, row.id, config.sessionSecret).token}`;
}

async function createLink(cookie: string, slug: string): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/links',
    headers: { ...(await csrfHeaders(app, cookie)), 'content-type': 'application/json' },
    payload: { slug, targetUrl: 'https://example.com/a' },
  });
  expect(response.statusCode, response.body).toBe(201);
}

function qr(slug: string, format: 'svg' | 'png', cookie?: string) {
  return app.inject({
    method: 'GET',
    url: `/api/links/${slug}/qr.${format}`,
    headers: cookie ? { cookie } : {},
  });
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-qr-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  config = testConfig(join(dir, 'test.db'));
  const checkTarget: CheckFn = async () => ({ status: 'ok', detail: 'reachable' });
  app = await buildApp({ config, db, checkTarget });
});

afterEach(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('GET /api/links/:slug/qr.svg', () => {
  it('returns the owner an SVG document as a named download', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');

    const response = await qr('acme-demo', 'svg', cookie);

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toMatch(/^image\/svg\+xml/);
    expect(response.body).toContain('<svg');
    expect(response.headers['content-disposition']).toBe('attachment; filename="acme-demo-qr.svg"');
    expect(response.headers['cache-control']).toBe('private, no-store');
  });

  it('answers 401 without a session, 403 for a non-owner and 404 for an unknown slug', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');

    expect((await qr('acme-demo', 'svg')).statusCode).toBe(401);

    const stranger = userCookie('stranger-1', 'stranger');
    expect((await qr('acme-demo', 'svg', stranger)).statusCode).toBe(403);

    expect((await qr('missing', 'svg', cookie)).statusCode).toBe(404);
  });
});

describe('GET /api/links/:slug/qr.png', () => {
  it('returns the owner a PNG with the PNG signature', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');

    const response = await qr('acme-demo', 'png', cookie);

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('image/png');
    expect([...response.rawPayload.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect(response.headers['content-disposition']).toBe('attachment; filename="acme-demo-qr.png"');
  });

  it('answers 401 without a session, 403 for a non-owner and 404 for an unknown slug', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');

    expect((await qr('acme-demo', 'png')).statusCode).toBe(401);

    const stranger = userCookie('stranger-2', 'stranger');
    expect((await qr('acme-demo', 'png', stranger)).statusCode).toBe(403);

    expect((await qr('missing', 'png', cookie)).statusCode).toBe(404);
  });
});

describe('QR payload', () => {
  it('encodes the link short URL in the SVG and PNG symbols', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    // The symbol's only job: the URL the redirect serves, from the stored slug.
    const expected = `${config.baseUrl}/acme-demo`;

    const svg = await qr('acme-demo', 'svg', cookie);
    expect(svg.statusCode).toBe(200);
    expect(svg.body).toBe(await renderQrSvg(expected));

    const png = await qr('acme-demo', 'png', cookie);
    expect(png.statusCode).toBe(200);
    expect(png.rawPayload.equals(await renderQrPng(expected))).toBe(true);
  });
});

describe('QR actions in the dashboard', () => {
  it('renders both downloads in the link row, desktop group and mobile disclosure', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');

    const response = await app.inject({ method: 'GET', url: '/dashboard', headers: { cookie } });
    expect(response.statusCode).toBe(200);

    const start = response.body.indexOf('data-link-row');
    const row = response.body.slice(start, response.body.indexOf('</tr>', start));
    expect(row).toContain('data-qr-actions');
    expect(row).toContain('data-qr-menu');
    expect(row).toContain('href="/api/links/acme-demo/qr.svg"');
    expect(row).toContain('href="/api/links/acme-demo/qr.png"');
    expect(row).toContain('download="acme-demo-qr.svg"');
    expect(row).toContain('download="acme-demo-qr.png"');
    expect(row.match(/data-qr-download="svg"/g)).toHaveLength(2);
    expect(row.match(/data-qr-download="png"/g)).toHaveLength(2);
  });

  it('renders the same downloads in the detail summary', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');

    const response = await app.inject({ method: 'GET', url: '/links/acme-demo', headers: { cookie } });
    expect(response.statusCode).toBe(200);

    const start = response.body.indexOf('id="summary-heading"');
    const summary = response.body.slice(start, response.body.indexOf('</section>', start));
    expect(summary).toContain('data-qr-actions');
    expect(summary).toContain('href="/api/links/acme-demo/qr.svg"');
    expect(summary).toContain('href="/api/links/acme-demo/qr.png"');
    expect(summary).toContain('download="acme-demo-qr.svg"');
    expect(summary).toContain('download="acme-demo-qr.png"');
    expect(summary).toContain('data-qr-menu');
  });
});
