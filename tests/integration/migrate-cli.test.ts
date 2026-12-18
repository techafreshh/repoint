import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDb } from '../../src/db/client.js';

const MIGRATIONS_DIR = fileURLToPath(new URL('../../src/db/migrations', import.meta.url));

function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort();
}

interface CliResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

let dir: string;
let dbPath: string;

function runMigrate(): CliResult {
  // Production-like env with no usable app secrets: a migration only needs
  // DATABASE_PATH, and an incident must not be blocked by unrelated values.
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'src/db/migrate-cli.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      DATABASE_PATH: dbPath,
      SESSION_SECRET: '',
      RETENTION_DAYS: '0',
    },
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function appliedVersions(): string[] {
  const db = openDb(dbPath);
  try {
    const rows = db
      .prepare('SELECT version FROM schema_migrations ORDER BY version')
      .all() as Array<{ version: string }>;
    return rows.map((row) => row.version);
  } finally {
    db.close();
  }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-migrate-cli-'));
  dbPath = join(dir, 'repoint.db');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('migrate CLI', () => {
  it('applies every migration with only DATABASE_PATH configured', () => {
    const result = runMigrate();
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('applied:');
    expect(result.stdout).toContain('001_initial.sql');
    expect(appliedVersions()).toEqual(migrationFiles());
  });

  it('reports an up-to-date database on a second run', () => {
    expect(runMigrate().status).toBe(0);
    const second = runMigrate();
    expect(second.status).toBe(0);
    expect(second.stdout.trim()).toBe('database is up to date');
  });
});
