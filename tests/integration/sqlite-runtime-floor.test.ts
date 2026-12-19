import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// The scripts' Node.js floor is an operator contract: a version that passes
// the preflight must be able to finish the backup. A `node` shim makes the
// boundary testable without a second Node.js runtime.

const BACKUP_SCRIPT = join(process.cwd(), 'scripts/backup.sh');
const RESTORE_SCRIPT = join(process.cwd(), 'scripts/restore.sh');
const FLOOR = '22.16';

interface ScriptResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

let dir: string;
let shimDir: string;
let backupDir: string;

function installNodeShim(version: string): void {
  const shim = join(shimDir, 'node');
  writeFileSync(
    shim,
    [
      '#!/usr/bin/env bash',
      'if [[ ${1:-} == --version ]]; then',
      `  echo "v${version}"`,
      '  exit 0',
      'fi',
      'exec "$REAL_NODE" "$@"',
      '',
    ].join('\n'),
  );
  chmodSync(shim, 0o755);
}

function runScript(script: string, args: string[], env: Record<string, string> = {}): ScriptResult {
  const result = spawnSync('bash', [script, ...args], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PATH: `${shimDir}:${process.env.PATH ?? ''}`,
      REAL_NODE: process.execPath,
      BACKUP_DIR: backupDir,
      ...env,
    },
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function nodeFloorStatements(path: string): string[] {
  return [...readFileSync(path, 'utf8').matchAll(/Node\.js >= (\d+\.\d+)/g)].map(
    (match) => match[1] ?? '',
  );
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-node-floor-'));
  shimDir = join(dir, 'bin');
  backupDir = join(dir, 'backups');
  mkdirSync(shimDir, { recursive: true });
  mkdirSync(backupDir, { recursive: true });
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('operator script Node.js floor', () => {
  it.each(['22.13.0', '22.15.0'])('backup.sh stops Node %s at the preflight', (version) => {
    installNodeShim(version);

    const result = runScript(BACKUP_SCRIPT, [], { DATABASE_PATH: '' });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`node:sqlite requires Node.js >= ${FLOOR} (found v${version})`);
    expect(result.stderr).not.toContain('database not found');
  });

  it('backup.sh accepts the floor boundary and moves on to the next check', () => {
    installNodeShim('22.16.0');

    const result = runScript(BACKUP_SCRIPT, [], { DATABASE_PATH: '' });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('DATABASE_PATH is required');
    expect(result.stderr).not.toContain('node:sqlite requires');
  });

  it('restore.sh applies the same floor', () => {
    installNodeShim('22.15.0');

    const result = runScript(RESTORE_SCRIPT, ['--scratch'], { DATABASE_PATH: '' });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`node:sqlite requires Node.js >= ${FLOOR} (found v22.15.0)`);
  });

  it('states one floor in the shared library, the backup script and the docs', () => {
    const lib = readFileSync(join(process.cwd(), 'scripts/lib/sqlite-counts.sh'), 'utf8');
    expect(/SQLITE_MIN_NODE="(\d+\.\d+)"/.exec(lib)?.[1]).toBe(FLOOR);
    expect(lib).not.toContain('22.13');

    for (const path of ['scripts/backup.sh', 'docs/RUNBOOK.md', 'docs/DEPLOY.md']) {
      const versions = nodeFloorStatements(join(process.cwd(), path));
      expect(versions.length, `${path} should state the floor`).toBeGreaterThan(0);
      expect(new Set(versions), path).toEqual(new Set([FLOOR]));
    }
  });
});
