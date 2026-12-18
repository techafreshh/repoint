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

type InjectResponse = Awaited<ReturnType<FastifyInstance['inject']>>;

let dir: string;
let db: Db;
const apps: FastifyInstance[] = [];

function configFor(overrides: Record<string, string> = {}): Config {
  return loadConfig({
    DATABASE_PATH: join(dir, 'test.db'),
    BASE_URL: 'http://localhost:3000',
    SESSION_SECRET: randomBytes(32).toString('hex'),
    IP_HASH_SECRET: randomBytes(32).toString('hex'),
    GITHUB_CLIENT_ID: 'client-id',
    GITHUB_CLIENT_SECRET: 'client-secret',
    ...overrides,
  });
}

async function boot(overrides: Record<string, string> = {}): Promise<{ app: FastifyInstance; config: Config }> {
  const config = configFor(overrides);
  const app = await buildApp({ config, db });
  apps.push(app);
  return { app, config };
}

function setCookies(response: InjectResponse): string[] {
  const raw = response.headers['set-cookie'];
  if (raw === undefined) return [];
  return Array.isArray(raw) ? raw : [String(raw)];
}

function attributes(cookies: string[], name: string): string[] {
  const cookie = cookies.find((value) => value.startsWith(`${name}=`));
  expect(cookie, `${name} cookie was not set`).toBeDefined();
  return (cookie ?? '').split(';').map((attribute) => attribute.trim().toLowerCase());
}

function insertUser(): number {
  const row = db
    .prepare('INSERT INTO users (github_id, login) VALUES (?, ?) RETURNING id')
    .get('u1', 'alice') as { id: number };
  return row.id;
}

/** Both cookies fed by isSecureRequest: the re-issued session and the OAuth state. */
async function issuedCookies(
  app: FastifyInstance,
  config: Config,
  headers: Record<string, string> = {},
): Promise<{ session: string[]; oauthState: string[] }> {
  const sessionCookie = `repoint_session=${createSession(db, insertUser(), config.sessionSecret).token}`;
  const login = await app.inject({
    method: 'GET',
    url: '/login',
    headers: { ...headers, cookie: sessionCookie },
  });
  expect(login.statusCode).toBe(302);

  const oauth = await app.inject({ method: 'GET', url: '/auth/github', headers });
  expect(oauth.statusCode).toBe(302);

  return { session: setCookies(login), oauthState: setCookies(oauth) };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-cookie-secure-'));
  db = openDb(join(dir, 'test.db'));
  migrate(db);
});

afterEach(async () => {
  for (const app of apps.splice(0)) await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('cookie Secure attribute', () => {
  it('forces Secure in production even over plain http', async () => {
    const { app, config } = await boot({ NODE_ENV: 'production' });

    const cookies = await issuedCookies(app, config);

    expect(attributes(cookies.session, 'repoint_session')).toContain('secure');
    expect(attributes(cookies.oauthState, 'repoint_oauth_state')).toContain('secure');
  });

  it('leaves Secure off over plain http outside production', async () => {
    const { app, config } = await boot();

    const cookies = await issuedCookies(app, config);

    expect(attributes(cookies.session, 'repoint_session')).not.toContain('secure');
    expect(attributes(cookies.oauthState, 'repoint_oauth_state')).not.toContain('secure');
  });

  it('follows a trusted forwarded https scheme outside production', async () => {
    const { app, config } = await boot({ TRUST_PROXY: '1' });

    const cookies = await issuedCookies(app, config, { 'x-forwarded-proto': 'https' });

    expect(attributes(cookies.session, 'repoint_session')).toContain('secure');
    expect(attributes(cookies.oauthState, 'repoint_oauth_state')).toContain('secure');
  });
});
