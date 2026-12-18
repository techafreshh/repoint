import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The script needs Docker to do anything real, so this suite only checks the
// interface every host can check: it parses, documents itself and rejects noise.
// The stack operations themselves are exercised by running the script.

const SCRIPT = join(process.cwd(), 'tests/e2e/survival.sh');

function run(args: string[]) {
  return spawnSync('bash', [SCRIPT, ...args], { cwd: process.cwd(), encoding: 'utf8' });
}

describe('tests/e2e/survival.sh', () => {
  it('is executable and parses as bash', () => {
    expect(statSync(SCRIPT).mode & 0o111).not.toBe(0);
    const result = spawnSync('bash', ['-n', SCRIPT], { encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
  });

  it('--help documents the daemon opt-in and the evidence log', () => {
    const result = run(['--help']);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('tests/e2e/survival.sh');
    expect(result.stdout).toContain('SURVIVAL_DAEMON_RESTART');
    expect(result.stdout).toContain('docs/evidence');
  });

  it('rejects an unknown flag with exit 2', () => {
    const result = run(['--not-a-flag']);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/unknown argument/);
  });
});
