import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDb } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';

// The inject suites never run src/server.ts as a process, so a boot failure
// (env loading, migration, listen, route registration) could pass them all.
// This test speaks to the real entrypoint over a real socket instead.

const BOOT_TIMEOUT_MS = 15_000;
const SHUTDOWN_TIMEOUT_MS = 5_000;

let dir: string;
let child: ChildProcess | null;

function reservePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      if (address === null || typeof address === 'string') {
        probe.close();
        reject(new Error('expected a TCP address'));
        return;
      }
      probe.close(() => resolve(address.port));
    });
  });
}

function stopChild(process_: ChildProcess): Promise<void> {
  if (process_.exitCode !== null || process_.signalCode !== null) return Promise.resolve();
  const exited = new Promise<void>((resolve) => process_.once('exit', () => resolve()));
  process_.kill('SIGTERM');
  const escalate = setTimeout(() => process_.kill('SIGKILL'), SHUTDOWN_TIMEOUT_MS);
  return exited.then(() => clearTimeout(escalate));
}

/** Polls a condition instead of guessing a fixed delay. */
async function until(condition: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 1_000; attempt += 1) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('condition not met');
}

async function waitForHealth(
  baseUrl: string,
  process_: ChildProcess,
  stderr: () => string,
): Promise<Response> {
  const deadline = Date.now() + BOOT_TIMEOUT_MS;
  let lastError: unknown;
  while (Date.now() < deadline) {
    if (process_.exitCode !== null || process_.signalCode !== null) {
      throw new Error(`server exited early (${process_.exitCode ?? process_.signalCode})\n${stderr()}`);
    }
    try {
      return await fetch(`${baseUrl}/healthz`, { signal: AbortSignal.timeout(1_000) });
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error(`server did not answer /healthz in ${BOOT_TIMEOUT_MS}ms: ${String(lastError)}\n${stderr()}`);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-boot-'));
  child = null;
});

afterEach(async () => {
  if (child) await stopChild(child);
  child = null;
  rmSync(dir, { recursive: true, force: true });
});

describe('the real server entrypoint', () => {
  it(
    'boots as a process and answers the runtime baseline probes',
    async () => {
      const port = await reservePort();
      const baseUrl = `http://127.0.0.1:${port}`;
      let stderr = '';
      const process_ = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: 'test',
          PORT: String(port),
          DATABASE_PATH: join(dir, 'boot.db'),
          BASE_URL: baseUrl,
          DEV_AUTH: '1',
          SESSION_SECRET: randomBytes(32).toString('hex'),
          IP_HASH_SECRET: randomBytes(32).toString('hex'),
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      child = process_;
      process_.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      // Drain stdout so a chatty child can never block on a full pipe.
      process_.stdout?.resume();

      const health = await waitForHealth(baseUrl, process_, () => stderr);
      expect(health.status).toBe(200);
      const body = (await health.json()) as { ok: boolean; db: string; version: string; uptime: number };
      expect(body).toMatchObject({ ok: true, db: 'ok', version: '0.1.0' });
      expect(typeof body.uptime).toBe('number');

      const missing = await fetch(`${baseUrl}/missing-slug`, { redirect: 'manual' });
      expect(missing.status).toBe(404);

      // Export routes registered in the real process, not just under inject.
      for (const format of ['csv', 'json']) {
        const response = await fetch(`${baseUrl}/api/links/missing-slug/hits.${format}`);
        expect(response.status, format).toBe(401);
      }
    },
    30_000,
  );

  it(
    'runs hit retention at boot and logs only the deleted count',
    async () => {
      const port = await reservePort();
      const baseUrl = `http://127.0.0.1:${port}`;
      const databasePath = join(dir, 'retention.db');
      const now = Date.now();
      const oldUa = 'RetentionOld/1.0 (fixture)';
      const recentUa = 'RetentionRecent/1.0 (fixture)';

      const seed = openDb(databasePath);
      try {
        migrate(seed);
        const user = seed
          .prepare("INSERT INTO users (github_id, login) VALUES ('1', 'owner') RETURNING id")
          .get() as { id: number };
        const link = seed
          .prepare("INSERT INTO links (user_id, slug) VALUES (?, 'keep-me') RETURNING id")
          .get(user.id) as { id: number };
        const target = seed
          .prepare(
            "INSERT INTO link_targets (link_id, version, target_url) VALUES (?, 1, 'https://example.com/talk') RETURNING id",
          )
          .get(link.id) as { id: number };
        seed
          .prepare("INSERT INTO events (link_id, user_id, type) VALUES (?, ?, 'target_repointed')")
          .run(link.id, user.id);
        const insertHit = seed.prepare(
          'INSERT INTO hits (link_id, target_id, ts, user_agent) VALUES (?, ?, ?, ?)',
        );
        insertHit.run(link.id, target.id, new Date(now - 31 * 24 * 60 * 60 * 1000).toISOString(), oldUa);
        insertHit.run(link.id, target.id, new Date(now - 24 * 60 * 60 * 1000).toISOString(), recentUa);
      } finally {
        seed.close();
      }

      let stdout = '';
      let stderr = '';
      const process_ = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: 'test',
          PORT: String(port),
          DATABASE_PATH: databasePath,
          BASE_URL: baseUrl,
          RETENTION_DAYS: '30',
          DEV_AUTH: '1',
          SESSION_SECRET: randomBytes(32).toString('hex'),
          IP_HASH_SECRET: randomBytes(32).toString('hex'),
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      child = process_;
      process_.stdout?.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      process_.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });

      const health = await waitForHealth(baseUrl, process_, () => stderr);
      expect(health.status).toBe(200);
      // The boot run happens before listen, so the line exists once health answers.
      await until(() => stdout.includes('{"deleted":1}'));
      await stopChild(process_);
      child = null;

      expect(stdout).toContain('{"deleted":1}');
      expect(stdout).not.toContain(oldUa);
      expect(stdout).not.toContain(recentUa);

      const check = openDb(databasePath);
      try {
        const rows = check.prepare('SELECT user_agent AS ua FROM hits ORDER BY id').all() as Array<{
          ua: string;
        }>;
        expect(rows.map((row) => row.ua)).toEqual([recentUa]);
        for (const table of ['links', 'link_targets', 'events']) {
          const row = check.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number };
          expect(row.n, table).toBe(1);
        }
      } finally {
        check.close();
      }
    },
    30_000,
  );

  it(
    'prunes expired sessions at boot and logs only the deleted count',
    async () => {
      const port = await reservePort();
      const baseUrl = `http://127.0.0.1:${port}`;
      const databasePath = join(dir, 'sessions.db');
      const now = Date.now();
      const expiredId = 'expired-session-fixture';
      const liveId = 'live-session-fixture';

      const seed = openDb(databasePath);
      try {
        migrate(seed);
        const user = seed
          .prepare("INSERT INTO users (github_id, login) VALUES ('1', 'owner') RETURNING id")
          .get() as { id: number };
        const insertSession = seed.prepare(
          'INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)',
        );
        insertSession.run(expiredId, user.id, new Date(now - 24 * 60 * 60 * 1000).toISOString());
        insertSession.run(liveId, user.id, new Date(now + 24 * 60 * 60 * 1000).toISOString());
      } finally {
        seed.close();
      }

      let stdout = '';
      let stderr = '';
      const process_ = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: 'test',
          PORT: String(port),
          DATABASE_PATH: databasePath,
          BASE_URL: baseUrl,
          DEV_AUTH: '1',
          SESSION_SECRET: randomBytes(32).toString('hex'),
          IP_HASH_SECRET: randomBytes(32).toString('hex'),
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      child = process_;
      process_.stdout?.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      process_.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });

      const health = await waitForHealth(baseUrl, process_, () => stderr);
      expect(health.status).toBe(200);
      // The boot run happens before listen, so the line exists once health answers.
      await until(() => stdout.includes('{"sessionsDeleted":1}'));
      await stopChild(process_);
      child = null;

      expect(stdout).toContain('{"sessionsDeleted":1}');
      expect(stdout).not.toContain(expiredId);

      const check = openDb(databasePath);
      try {
        const rows = check.prepare('SELECT id FROM sessions ORDER BY id').all() as Array<{ id: string }>;
        expect(rows.map((row) => row.id)).toEqual([liveId]);
      } finally {
        check.close();
      }
    },
    30_000,
  );

  it(
    'never writes a forwarded client address to the database or the app log',
    async () => {
      const port = await reservePort();
      const baseUrl = `http://127.0.0.1:${port}`;
      const databasePath = join(dir, 'privacy.db');
      // Documentation-range addresses: the sweep proves they are dropped, so
      // they must never be mistaken for a real client.
      const sweptAddress = '203.0.113.7';
      const secondAddress = '203.0.113.8';
      const identityUa = 'PrivacySweep/1.0 (fixture)';

      const seed = openDb(databasePath);
      try {
        migrate(seed);
        const user = seed
          .prepare("INSERT INTO users (github_id, login) VALUES ('dev-local', 'dev') RETURNING id")
          .get() as { id: number };
        const link = seed
          .prepare("INSERT INTO links (user_id, slug) VALUES (?, 'privacy-sweep') RETURNING id")
          .get(user.id) as { id: number };
        const target = seed
          .prepare(
            "INSERT INTO link_targets (link_id, version, target_url) VALUES (?, 1, 'https://example.com/privacy') RETURNING id",
          )
          .get(link.id) as { id: number };
        seed.prepare('UPDATE links SET active_target_id = ? WHERE id = ?').run(target.id, link.id);
      } finally {
        seed.close();
      }

      let stdout = '';
      let stderr = '';
      const process_ = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          // development keeps Fastify's request logging on, which is half the sweep.
          NODE_ENV: 'development',
          PORT: String(port),
          DATABASE_PATH: databasePath,
          BASE_URL: baseUrl,
          TRUST_PROXY: '1',
          DEV_AUTH: '1',
          SESSION_SECRET: randomBytes(32).toString('hex'),
          IP_HASH_SECRET: randomBytes(32).toString('hex'),
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      child = process_;
      process_.stdout?.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      process_.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });

      const health = await waitForHealth(baseUrl, process_, () => stderr);
      expect(health.status).toBe(200);

      const request = (path: string, init: RequestInit = {}): Promise<Response> =>
        fetch(`${baseUrl}${path}`, {
          redirect: 'manual',
          ...init,
          headers: { 'x-forwarded-for': sweptAddress, ...(init.headers ?? {}) },
        });

      const login = await request('/dev-login');
      expect(login.status).toBe(302);
      const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
      expect(cookie).toContain('repoint_session=');
      const authed = { cookie };

      const csrf = await request('/api/csrf', { headers: authed });
      expect(csrf.status).toBe(200);

      // Every route class that observes a client address, each carrying the address.
      const sweep: Array<{ path: string; init?: RequestInit }> = [
        { path: '/privacy-sweep' },
        { path: '/privacy-sweep', init: { method: 'HEAD' } },
        { path: '/healthz' },
        { path: '/dashboard', init: { headers: authed } },
        { path: '/links/privacy-sweep', init: { headers: authed } },
        { path: '/api/links/privacy-sweep/hits.csv', init: { headers: authed } },
        { path: '/api/links/privacy-sweep/hits.json', init: { headers: authed } },
        { path: '/api/links/privacy-sweep/qr.svg', init: { headers: authed } },
        { path: '/missing-link' },
        { path: '/login' },
        { path: '/auth/github' },
        { path: '/auth/github/callback?code=sweep&state=sweep' },
      ];
      for (const { path, init } of sweep) {
        const response = await request(path, init);
        expect(response.status, path).toBeLessThan(500);
        await response.body?.cancel();
      }

      // Same UA from two addresses: the hash must differ, which proves the
      // forwarded address really is the identity input and not ignored.
      for (const address of [sweptAddress, secondAddress]) {
        const response = await request('/privacy-sweep', {
          headers: { 'user-agent': identityUa, 'x-forwarded-for': address },
        });
        expect(response.status).toBe(302);
        await response.body?.cancel();
      }

      await until(() => stdout.includes('incoming request'));
      await stopChild(process_);
      child = null;

      expect(stdout).toContain('incoming request');
      expect(stdout).not.toContain('code=sweep');

      const check = openDb(databasePath);
      try {
        const tables = check
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
          )
          .all() as Array<{ name: string }>;
        expect(tables.length).toBeGreaterThan(0);
        const dump = tables
          .map(({ name }) => `${name}: ${JSON.stringify(check.prepare(`SELECT * FROM "${name}"`).all())}`)
          .join('\n');
        expect(dump.length).toBeGreaterThan(0);

        for (const address of [sweptAddress, secondAddress]) {
          expect(dump, 'database dump').not.toContain(address);
          expect(stdout, 'stdout').not.toContain(address);
          expect(stderr, 'stderr').not.toContain(address);
        }

        const identities = check
          .prepare('SELECT visitor_hash AS hash FROM hits WHERE user_agent = ? ORDER BY id')
          .all(identityUa) as Array<{ hash: string }>;
        expect(identities).toHaveLength(2);
        expect(new Set(identities.map((row) => row.hash)).size).toBe(2);
      } finally {
        check.close();
      }
    },
    30_000,
  );
});
