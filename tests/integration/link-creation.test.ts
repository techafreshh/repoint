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

function userCookie(githubId: string, login: string, plan = 'free'): string {
  const row = db
    .prepare('INSERT INTO users (github_id, login, plan) VALUES (?, ?, ?) RETURNING id')
    .get(githubId, login, plan) as { id: number };
  return `repoint_session=${createSession(db, row.id, config.sessionSecret).token}`;
}

async function post(cookie: string, payload: Record<string, unknown>) {
  return app.inject({
    method: 'POST',
    url: '/api/links',
    headers: {
      cookie,
      'content-type': 'application/json',
      'x-csrf-token': await fetchCsrfToken(app, cookie),
    },
    payload,
  });
}

function storedLink(slug: string): { slug: string; expiresAt: string | null } | undefined {
  return db.prepare('SELECT slug, expires_at AS expiresAt FROM links WHERE slug = ?').get(slug) as
    | { slug: string; expiresAt: string | null }
    | undefined;
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-create-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
  config = testConfig(join(dir, 'test.db'));
  app = await buildApp({ config, db });
});

afterEach(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('link creation acceptance', () => {
  it('creates acme-demo for a user with no active link and reports 3 repoints left', async () => {
    const response = await post(await devCookie(), {
      slug: 'acme-demo',
      targetUrl: 'https://example.com/demo',
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      slug: 'acme-demo',
      shortUrl: 'http://localhost:3000/acme-demo',
      activeTarget: { version: 1, url: 'https://example.com/demo' },
      repointsRemaining: 3,
    });
  });

  it('reports slug_taken when another account creates ACME-DEMO', async () => {
    expect(
      (await post(await devCookie(), { slug: 'acme-demo', targetUrl: 'https://example.com/a' }))
        .statusCode,
    ).toBe(201);

    const response = await post(userCookie('u2', 'bob'), {
      slug: 'ACME-DEMO',
      targetUrl: 'https://example.com/b',
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'slug_taken' });
  });

  it('reports slug_taken before free_link_limit for the same account', async () => {
    const cookie = await devCookie();
    expect(
      (await post(cookie, { slug: 'acme-demo', targetUrl: 'https://example.com/a' })).statusCode,
    ).toBe(201);

    const duplicate = await post(cookie, { slug: 'ACME-DEMO', targetUrl: 'https://example.com/b' });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toEqual({ error: 'slug_taken' });
  });

  it.each(['healthz', 'HeAlThZ', 'links', 'FAVICON', 'dev-login'])(
    'rejects the reserved slug %s',
    async (slug) => {
      const response = await post(await devCookie(), { slug, targetUrl: 'https://example.com' });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: 'reserved_slug' });
    },
  );

  it.each(['javascript:alert(1)', 'data:text/html,hello', 'ftp://example.com', 'file:///etc/passwd'])(
    'rejects the target %s',
    async (targetUrl) => {
      const response = await post(await devCookie(), { slug: 'acme-demo', targetUrl });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: 'invalid_target' });
    },
  );

  it.each(['ab', '-demo', 'demo-', 'has space', 'bad_slug', 'a'.repeat(41)])(
    'rejects the invalid slug %j',
    async (slug) => {
      const response = await post(await devCookie(), { slug, targetUrl: 'https://example.com' });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: 'invalid_slug' });
    },
  );

  it('rejects an empty slug instead of generating one', async () => {
    const response = await post(await devCookie(), { slug: '', targetUrl: 'https://example.com' });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_slug' });
  });

  it('rejects a second active link on the free plan', async () => {
    const cookie = await devCookie();
    expect(
      (await post(cookie, { slug: 'first-link', targetUrl: 'https://example.com/a' })).statusCode,
    ).toBe(201);

    const response = await post(cookie, { slug: 'second-link', targetUrl: 'https://example.com/b' });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'free_link_limit' });
  });
});

describe('link creation storage', () => {
  it('stores an uppercase slug lowercased', async () => {
    const response = await post(await devCookie(), {
      slug: 'ACME-Demo',
      targetUrl: 'https://example.com',
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().slug).toBe('acme-demo');
    expect(storedLink('acme-demo')?.slug).toBe('acme-demo');
  });

  it('treats a legacy mixed-case row as a duplicate', async () => {
    const ownerId = db
      .prepare("INSERT INTO users (github_id, login) VALUES ('legacy', 'legacy') RETURNING id")
      .get() as { id: number };
    db.prepare("INSERT INTO links (user_id, slug) VALUES (?, 'Legacy')").run(ownerId.id);

    const response = await post(await devCookie(), {
      slug: 'legacy',
      targetUrl: 'https://example.com',
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'slug_taken' });
  });

  it('generates an 8-character slug when the field is omitted', async () => {
    const response = await post(await devCookie(), { targetUrl: 'https://example.com/random' });
    expect(response.statusCode).toBe(201);
    const body = response.json() as { slug: string; shortUrl: string };
    expect(body.slug).toMatch(/^[a-z0-9]{8}$/);
    expect(body.shortUrl).toBe(`http://localhost:3000/${body.slug}`);
    expect(storedLink(body.slug)).toBeTruthy();
  });

  it('normalizes expiresAt to UTC and stores null when omitted', async () => {
    const expiring = await post(userCookie('u-exp', 'expiring'), {
      slug: 'expiring',
      targetUrl: 'https://example.com',
      expiresAt: '2030-01-02T03:04:05+02:00',
    });
    expect(expiring.statusCode).toBe(201);
    expect(storedLink('expiring')?.expiresAt).toBe('2030-01-02T01:04:05.000Z');

    const forever = await post(userCookie('u-null', 'forever'), {
      slug: 'forever',
      targetUrl: 'https://example.com',
      expiresAt: null,
    });
    expect(forever.statusCode).toBe(201);
    expect(storedLink('forever')?.expiresAt).toBeNull();
  });

  it.each(['tomorrow', '2030-01-02', '2030-01-02T03:04:05', 42])(
    'rejects the expiry %j',
    async (expiresAt) => {
      const response = await post(await devCookie(), {
        slug: 'later',
        targetUrl: 'https://example.com',
        expiresAt,
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: 'invalid_expiry' });
    },
  );

  it('rejects a past expiry and stores no link', async () => {
    const response = await post(await devCookie(), {
      slug: 'past-expiry',
      targetUrl: 'https://example.com',
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_expiry' });
    expect(storedLink('past-expiry')).toBeUndefined();
  });

  it('accepts a 2048-character target and rejects 2049', async () => {
    const cookie = await devCookie();
    const prefix = 'https://example.com/';

    const tooLong = prefix + 'a'.repeat(2049 - prefix.length);
    const rejected = await post(cookie, { slug: 'long-link', targetUrl: tooLong });
    expect(rejected.statusCode).toBe(400);
    expect(rejected.json()).toEqual({ error: 'invalid_target' });

    const exact = prefix + 'a'.repeat(2048 - prefix.length);
    const accepted = await post(cookie, { slug: 'long-link', targetUrl: exact });
    expect(accepted.statusCode).toBe(201);
    expect(accepted.json().activeTarget.url).toBe(exact);
  });

  it('frees the free slot when the first link is soft-deleted', async () => {
    const cookie = await devCookie();
    expect(
      (await post(cookie, { slug: 'first-link', targetUrl: 'https://example.com/a' })).statusCode,
    ).toBe(201);

    db.prepare("UPDATE links SET deleted_at = ? WHERE slug = 'first-link'").run(
      new Date().toISOString(),
    );

    const response = await post(cookie, { slug: 'second-link', targetUrl: 'https://example.com/b' });
    expect(response.statusCode).toBe(201);
  });

  it('does not limit a non-free plan', async () => {
    const cookie = userCookie('u-pro', 'pro-user', 'pro');
    const first = await post(cookie, { slug: 'pro-one', targetUrl: 'https://example.com/a' });
    expect(first.statusCode).toBe(201);
    expect(first.json().repointsRemaining).toBeNull();
    expect((await post(cookie, { slug: 'pro-two', targetUrl: 'https://example.com/b' })).statusCode).toBe(201);
  });
});
