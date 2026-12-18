import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';

// The scripts are the product here: every case runs the real shell entrypoint
// against a real migrated database instead of calling their internals.

const BACKUP_SCRIPT = join(process.cwd(), 'scripts/backup.sh');
const RESTORE_SCRIPT = join(process.cwd(), 'scripts/restore.sh');

interface ScriptResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

let dir: string;
let dataDir: string;
let backupDir: string;
let dbPath: string;
let db: Db;

function seedDatabase(): void {
  const user = db
    .prepare("INSERT INTO users (github_id, login) VALUES ('1', 'alice') RETURNING id")
    .get() as { id: number };
  const hitsPerSlug = [
    ['alpha', 3],
    ['beta', 2],
  ] as const;
  for (const [slug, hitCount] of hitsPerSlug) {
    const link = db
      .prepare('INSERT INTO links (user_id, slug) VALUES (?, ?) RETURNING id')
      .get(user.id, slug) as { id: number };
    const target = db
      .prepare('INSERT INTO link_targets (link_id, version, target_url) VALUES (?, 1, ?) RETURNING id')
      .get(link.id, `https://example.com/${slug}`) as { id: number };
    db.prepare('UPDATE links SET active_target_id = ? WHERE id = ?').run(target.id, link.id);
    for (let index = 0; index < hitCount; index += 1) {
      db.prepare('INSERT INTO hits (link_id, target_id, user_agent) VALUES (?, ?, ?)').run(
        link.id,
        target.id,
        'backup-restore fixture',
      );
    }
  }
}

function runScript(script: string, args: string[], env: Record<string, string> = {}): ScriptResult {
  const result = spawnSync('bash', [script, ...args], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_PATH: dbPath,
      BACKUP_DIR: backupDir,
      ...env,
    },
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function backupFiles(target = backupDir): string[] {
  return readdirSync(target)
    .filter((name) => name.endsWith('.db.gz'))
    .sort();
}

function runBackup(env: Record<string, string> = {}): string {
  const result = runScript(BACKUP_SCRIPT, [], env);
  expect(result.status, result.stderr).toBe(0);
  const files = backupFiles();
  expect(files).toHaveLength(1);
  const file = files[0];
  if (file === undefined) throw new Error('backup file missing');
  return join(backupDir, file);
}

function countRows(path: string, table: 'links' | 'hits'): number {
  const reader = new Database(path, { readonly: true });
  try {
    return (reader.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  } finally {
    reader.close();
  }
}

function writeDatedBackups(target: string, count: number): void {
  mkdirSync(target, { recursive: true });
  for (let index = 0; index < count; index += 1) {
    const day = new Date(Date.UTC(2026, 0, 1) - index * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10)
      .replaceAll('-', '');
    const name = join(target, `repoint-${day}T00000000000000000Z.db.gz`);
    writeFileSync(name, '');
    writeFileSync(`${name}.counts`, 'links=0\nhits=0\n');
  }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-backup-restore-'));
  dataDir = join(dir, 'data');
  backupDir = join(dir, 'backups');
  dbPath = join(dataDir, 'repoint.db');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(backupDir, { recursive: true });
  db = openDb(dbPath);
  migrate(db);
  seedDatabase();
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('scripts/backup.sh', () => {
  it('backs up an open database into one gzipped file outside the data directory', () => {
    // The seeding connection stays open (WAL mode) while the script runs.
    const file = runBackup();

    expect(file.startsWith(dataDir + sep)).toBe(false);
    expect(readFileSync(`${file}.counts`, 'utf8')).toBe('links=2\nhits=5\n');
    const gzip = spawnSync('gzip', ['-t', file], { encoding: 'utf8' });
    expect(gzip.status, gzip.stderr).toBe(0);
  });

  it('fails fast without a database and refuses a backup directory inside it', () => {
    const noDatabase = runScript(BACKUP_SCRIPT, [], { DATABASE_PATH: '' });
    expect(noDatabase.status).toBe(1);
    expect(noDatabase.stderr).toMatch(/DATABASE_PATH is required/);

    const inside = runScript(BACKUP_SCRIPT, [], { BACKUP_DIR: join(dataDir, 'backups') });
    expect(inside.status).toBe(1);
    expect(inside.stderr).toMatch(/BACKUP_DIR must be outside the database directory/);
    expect(backupFiles()).toHaveLength(0);
  });
});

describe('scripts/restore.sh', () => {
  it('restores into a scratch database with the backed-up link and hit counts', () => {
    const file = runBackup();
    const scratchDir = join(dir, 'scratch');

    const result = runScript(RESTORE_SCRIPT, [
      '--scratch',
      '--backup',
      file,
      '--scratch-dir',
      scratchDir,
    ]);

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(`scratch_database=${join(scratchDir, 'repoint.db')}`);
    expect(result.stdout).toContain('links=2');
    expect(result.stdout).toContain('hits=5');
    expect(countRows(join(scratchDir, 'repoint.db'), 'links')).toBe(2);
    expect(countRows(join(scratchDir, 'repoint.db'), 'hits')).toBe(5);
  });

  it('refuses a corrupted backup and leaves the production database untouched', () => {
    const file = runBackup();
    const corrupt = join(dir, 'corrupt.db.gz');
    const compressed = readFileSync(file);
    writeFileSync(corrupt, compressed.subarray(0, Math.floor(compressed.length / 2)));
    const before = readFileSync(dbPath);

    const result = runScript(RESTORE_SCRIPT, ['--backup', corrupt, '--database', dbPath, '--force']);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/cannot decompress|integrity check/);
    expect(readFileSync(dbPath).equals(before)).toBe(true);
    expect(readdirSync(dataDir).some((name) => name.includes('pre-restore'))).toBe(false);
  });

  it('refuses a backup whose manifest does not match the restored counts', () => {
    const file = runBackup();
    writeFileSync(`${file}.counts`, 'links=99\nhits=5\n');

    const result = runScript(RESTORE_SCRIPT, ['--scratch', '--backup', file]);

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/count mismatch: restored links=2 hits=5, manifest links=99 hits=5/);
  });

  it('replaces a production database only after verification', () => {
    const file = runBackup();
    const target = join(dir, 'restored', 'repoint.db');

    const result = runScript(RESTORE_SCRIPT, [
      '--backup',
      file,
      '--database',
      target,
      '--force',
      '--scratch-dir',
      join(dir, 'scratch'),
    ]);

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(`restored_database=${target}`);
    expect(countRows(target, 'links')).toBe(2);
    expect(countRows(target, 'hits')).toBe(5);
  });
});

describe('retention', () => {
  it('keeps at most 14 daily and 8 weekly backups of 20', () => {
    writeDatedBackups(backupDir, 20);

    const result = runScript(BACKUP_SCRIPT, ['--retention-only'], { DATABASE_PATH: '' });

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toMatch(/kept_daily=14/);
    const weekly = Number(/kept_weekly=(\d+)/.exec(result.stdout)?.[1]);
    expect(weekly).toBeLessThanOrEqual(8);
    expect(backupFiles().length).toBeLessThanOrEqual(22);
    expect(readdirSync(backupDir).filter((name) => name.endsWith('.counts'))).toHaveLength(
      backupFiles().length,
    );
  });

  it('keeps exactly 22 backups out of 100 dated files', () => {
    writeDatedBackups(backupDir, 100);

    const result = runScript(BACKUP_SCRIPT, ['--retention-only'], { DATABASE_PATH: '' });

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('retention: kept_daily=14 kept_weekly=8 deleted=78');
    expect(backupFiles()).toHaveLength(22);
  });
});
