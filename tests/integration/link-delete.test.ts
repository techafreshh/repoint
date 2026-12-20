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
    // One slot per account: the suite proves deletion frees it.
    FREE_LINK_LIMIT: '1',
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

async function createLink(cookie: string, slug: string): Promise<number> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/links',
    headers: {
      cookie,
      'content-type': 'application/json',
      'x-csrf-token': await fetchCsrfToken(app, cookie),
    },
    payload: { slug, targetUrl: `https://example.com/${slug}` },
  });
  return response.statusCode;
}

async function removeLink(cookie: string, slug: string) {
  return app.inject({
    method: 'DELETE',
    url: `/api/links/${slug}`,
    headers: { cookie, 'x-csrf-token': await fetchCsrfToken(app, cookie) },
  });
}

function deletedAt(slug: string): string | null {
  const row = db.prepare('SELECT deleted_at AS deletedAt FROM links WHERE slug = ?').get(slug) as
    | { deletedAt: string | null }
    | undefined;
  if (!row) throw new Error(`link ${slug} is missing`);
  return row.deletedAt;
}

function linkAndTargetCount(slug: string): { links: number; targets: number } {
  const links = db.prepare('SELECT COUNT(*) AS count FROM links WHERE slug = ?').get(slug) as {
    count: number;
  };
  const targets = db
    .prepare('SELECT COUNT(*) AS count FROM link_targets WHERE link_id = (SELECT id FROM links WHERE slug = ?)')
    .get(slug) as { count: number };
  return { links: links.count, targets: targets.count };
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-delete-'));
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

describe('DELETE /api/links/:slug', () => {
  it('soft-deletes for the owner and keeps the link, target and audit rows', async () => {
    const cookie = await devCookie();
    expect(await createLink(cookie, 'acme-demo')).toBe(201);

    const response = await removeLink(cookie, 'acme-demo');
    expect(response.statusCode).toBe(204);
    expect(response.body).toBe('');
    expect(deletedAt('acme-demo')).not.toBeNull();
    expect(linkAndTargetCount('acme-demo')).toEqual({ links: 1, targets: 1 });
  });

  it('answers 410 gone on a second delete', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    expect((await removeLink(cookie, 'acme-demo')).statusCode).toBe(204);

    const second = await removeLink(cookie, 'acme-demo');
    expect(second.statusCode).toBe(410);
    expect(second.json()).toEqual({ error: 'gone' });
  });

  it('returns 404 for an unknown slug', async () => {
    const response = await removeLink(await devCookie(), 'missing-link');
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found' });
  });

  it('returns 403 for a non-owner and leaves the link live', async () => {
    await createLink(await devCookie(), 'acme-demo');
    const stranger = userCookie('u2', 'bob');

    const response = await removeLink(stranger, 'acme-demo');
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'forbidden' });
    expect(deletedAt('acme-demo')).toBeNull();

    const redirect = await app.inject({ method: 'GET', url: '/acme-demo' });
    expect(redirect.statusCode).toBe(302);
  });

  it('returns 401 without a session', async () => {
    await createLink(await devCookie(), 'acme-demo');
    const response = await app.inject({ method: 'DELETE', url: '/api/links/acme-demo' });
    expect(response.statusCode).toBe(401);
    expect(deletedAt('acme-demo')).toBeNull();
  });

  it('returns 403 csrf without the token and does not delete', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');

    const response = await app.inject({
      method: 'DELETE',
      url: '/api/links/acme-demo',
      headers: { cookie },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'csrf' });
    expect(deletedAt('acme-demo')).toBeNull();
  });

  it('frees the single free-plan slot for a new link', async () => {
    const cookie = await devCookie();
    expect(await createLink(cookie, 'first-link')).toBe(201);
    expect(await createLink(cookie, 'second-link')).toBe(409);

    expect((await removeLink(cookie, 'first-link')).statusCode).toBe(204);
    expect(await createLink(cookie, 'second-link')).toBe(201);

    const list = await app.inject({ method: 'GET', url: '/api/links', headers: { cookie } });
    expect(list.statusCode).toBe(200);
    expect(list.json().items.map((item: { slug: string }) => item.slug)).toEqual(['second-link']);
  });
});

describe('public /:slug after deletion', () => {
  it('returns 410 with the removed page instead of redirecting', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    await removeLink(cookie, 'acme-demo');

    const response = await app.inject({ method: 'GET', url: '/acme-demo' });
    expect(response.statusCode).toBe(410);
    expect(response.body).toContain('This link was removed');
    expect(response.body).toContain('acme-demo');
    expect(response.headers['cache-control']).toBe(
      'no-store, no-cache, must-revalidate, max-age=0, private',
    );

    const head = await app.inject({ method: 'HEAD', url: '/acme-demo' });
    expect(head.statusCode).toBe(410);
    expect(head.body).toBe('');
  });

  it('keeps the owner detail API at 404 for a deleted link', async () => {
    const cookie = await devCookie();
    await createLink(cookie, 'acme-demo');
    await removeLink(cookie, 'acme-demo');

    const response = await app.inject({
      method: 'GET',
      url: '/api/links/acme-demo',
      headers: { cookie },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found' });
  });
});
