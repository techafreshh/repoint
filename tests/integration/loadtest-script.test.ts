import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';
import { P95_BUDGET_MS } from '../../scripts/loadtest/metrics.js';

interface CliResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

let dir: string;
let dbPath: string;
let db: Db;
let app: FastifyInstance;
let baseUrl: string;

function seedLink(slug: string): void {
  const user = db
    .prepare('INSERT INTO users (github_id, login) VALUES (?, ?) RETURNING id')
    .get('gh-loadtest', 'loadtest') as { id: number };
  const link = db
    .prepare('INSERT INTO links (user_id, slug) VALUES (?, ?) RETURNING id')
    .get(user.id, slug) as { id: number };
  const target = db
    .prepare('INSERT INTO link_targets (link_id, version, target_url) VALUES (?, 1, ?) RETURNING id')
    .get(link.id, 'https://example.com/target') as { id: number };
  db.prepare('UPDATE links SET active_target_id = ? WHERE id = ?').run(target.id, link.id);
}

/** Async spawn keeps this process' event loop free to answer the load it generates. */
function runLoadtest(args: string[], env: Record<string, string>): Promise<CliResult> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'scripts/loadtest.ts', ...args], {
      cwd: process.cwd(),
      env: { ...process.env, ...env },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('close', (status) => resolve({ status, stdout, stderr }));
    child.on('error', (error) => resolve({ status: null, stdout, stderr: `${stderr}${String(error)}` }));
  });
}

function latencyFiles(evidenceDir: string): string[] {
  return readdirSync(evidenceDir).filter((file) => /^latency-.+\.json$/.test(file));
}

/** Reserve then release a port so the connection is refused deterministically. */
async function refusedPort(): Promise<number> {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-loadtest-'));
  dbPath = join(dir, 'loadtest.db');
  db = openDb(dbPath);
  migrate(db);
  seedLink('walk');
  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: dbPath,
    SESSION_SECRET: randomBytes(32).toString('hex'),
    IP_HASH_SECRET: randomBytes(32).toString('hex'),
    LOADTEST_SKIP_HITS: '1',
  });
  app = await buildApp({ config, db });
  baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });
});

afterEach(async () => {
  await app.close();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('loadtest script', () => {
  it(
    'discovers a link, prints one JSON summary and writes the evidence file',
    async () => {
      const evidenceDir = join(dir, 'evidence');
      const result = await runLoadtest(['--rps', '100', '--duration', '0.2', '--evidence-dir', evidenceDir], {
        NODE_ENV: 'test',
        DATABASE_PATH: dbPath,
        BASE_URL: baseUrl,
        SESSION_SECRET: randomBytes(32).toString('hex'),
        LOADTEST_SKIP_HITS: '1',
      });

      expect(result.status, result.stderr).not.toBeNull();
      const lines = result.stdout.trim().split('\n');
      expect(lines).toHaveLength(1);
      const evidence = JSON.parse(lines[0]!) as Record<string, unknown>;
      expect(typeof evidence.p50).toBe('number');
      expect(typeof evidence.p95).toBe('number');
      expect(evidence.errors).toBe(0);
      expect(evidence.rps).toBe(100);
      expect(evidence.slug).toBe('walk');
      const expectedExit =
        (evidence.errors as number) > 0 || (evidence.p95 as number) >= P95_BUDGET_MS ? 1 : 0;
      expect(result.status).toBe(expectedExit);

      const files = latencyFiles(evidenceDir);
      expect(files).toHaveLength(1);
      const text = readFileSync(join(evidenceDir, files[0]!), 'utf8');
      expect(text).toContain('"rps":100');
      const written = JSON.parse(text) as Record<string, unknown>;
      expect(typeof written.p95).toBe('number');
      expect(written.environment).toMatchObject({ node: process.version, platform: process.platform });
    },
    20_000,
  );

  it(
    'exits 1 when the target answers slower than the p95 budget',
    async () => {
      const slow = http.createServer((_request, response) => {
        setTimeout(() => {
          response.writeHead(302, { location: 'https://example.com/slow' });
          response.end();
        }, 70);
      });
      await new Promise<void>((resolve) => slow.listen(0, '127.0.0.1', () => resolve()));
      const { port } = slow.address() as AddressInfo;
      try {
        const evidenceDir = join(dir, 'evidence-slow');
        const result = await runLoadtest(
          [
            '--slug',
            'slow',
            '--base-url',
            `http://127.0.0.1:${port}`,
            '--rps',
            '5',
            '--duration',
            '1',
            '--evidence-dir',
            evidenceDir,
          ],
          {
            NODE_ENV: 'test',
            DATABASE_PATH: dbPath,
            BASE_URL: `http://127.0.0.1:${port}`,
            SESSION_SECRET: randomBytes(32).toString('hex'),
            LOADTEST_SKIP_HITS: '1',
          },
        );

        expect(result.status, result.stderr).toBe(1);
        const evidence = JSON.parse(result.stdout.trim()) as Record<string, unknown>;
        expect(evidence.p95).toBeGreaterThanOrEqual(50);
        expect(evidence.errors).toBe(0);
        expect(latencyFiles(evidenceDir)).toHaveLength(1);
      } finally {
        slow.closeAllConnections();
        await new Promise<void>((resolve) => slow.close(() => resolve()));
      }
    },
    20_000,
  );

  it(
    'exits 1 when every request fails, even though fast failures keep p95 low',
    async () => {
      const port = await refusedPort();
      const evidenceDir = join(dir, 'evidence-refused');
      const result = await runLoadtest(
        [
          '--slug',
          'walk',
          '--base-url',
          `http://127.0.0.1:${port}`,
          '--rps',
          '20',
          '--duration',
          '0.2',
          '--evidence-dir',
          evidenceDir,
        ],
        {
          NODE_ENV: 'test',
          DATABASE_PATH: dbPath,
          BASE_URL: `http://127.0.0.1:${port}`,
          SESSION_SECRET: randomBytes(32).toString('hex'),
          LOADTEST_SKIP_HITS: '1',
        },
      );

      expect(result.status, result.stderr).toBe(1);
      const evidence = JSON.parse(result.stdout.trim()) as Record<string, unknown>;
      expect(evidence.errors).toBe(evidence.requests);
      expect(evidence.errors as number).toBeGreaterThan(0);
      expect(evidence.p95 as number).toBeLessThan(P95_BUDGET_MS);
      expect(latencyFiles(evidenceDir)).toHaveLength(1);
    },
    20_000,
  );
});
