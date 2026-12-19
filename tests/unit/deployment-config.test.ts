import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';

function read(path: string): string {
  return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
}

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

const composeFile = read('docker-compose.yml');
const caddyfile = read('Caddyfile');
const envExample = read('.env.example');
const dockerfile = read('Dockerfile');
const README = read('README.md');
const AGENTS = read('AGENTS.md');

interface ComposePort {
  target: number;
  published?: string;
  protocol: string;
}

interface ComposeVolumeMount {
  type: string;
  source?: string;
  target: string;
}

interface ComposeService {
  ports?: ComposePort[];
  volumes?: ComposeVolumeMount[];
  environment?: Record<string, string>;
  restart?: string;
  healthcheck?: { test: string[] };
}

interface ComposeConfig {
  services: Record<string, ComposeService | undefined>;
  volumes: Record<string, unknown>;
}

function composeAvailable(): boolean {
  try {
    execFileSync('docker', ['compose', 'version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

// --env-file /dev/null ignores any developer .env so the defaults are what is checked.
function composeConfig(env: NodeJS.ProcessEnv = process.env, envFile = '/dev/null'): ComposeConfig {
  const output = execFileSync('docker', ['compose', '--env-file', envFile, 'config', '--format', 'json'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    env,
  });
  return JSON.parse(output) as ComposeConfig;
}

const hasCompose = composeAvailable();

describe('docker compose stack', () => {
  it.skipIf(!hasCompose)('parses without a .env file', { timeout: 30_000 }, () => {
    expect(() =>
      execFileSync('docker', ['compose', '--env-file', '/dev/null', 'config', '--quiet'], {
        cwd: REPO_ROOT,
        stdio: 'ignore',
      }),
    ).not.toThrow();
  });

  it.skipIf(!hasCompose)('publishes only Caddy on 80 and 443', { timeout: 30_000 }, () => {
    const config = composeConfig();
    expect(config.services.app?.ports ?? []).toEqual([]);
    expect(config.services.caddy?.ports?.map((port) => port.published)).toEqual(['80', '443']);
  });

  it.skipIf(!hasCompose)('declares the persistent volumes and mounts app_data at /data', { timeout: 30_000 }, () => {
    const config = composeConfig();
    expect(Object.keys(config.volumes).sort()).toEqual(['app_data', 'caddy_config', 'caddy_data']);
    expect(config.services.app?.volumes).toContainEqual(
      expect.objectContaining({ type: 'volume', source: 'app_data', target: '/data' }),
    );
    expect(config.services.caddy?.volumes?.map((mount) => mount.source)).toEqual(
      expect.arrayContaining(['caddy_data', 'caddy_config']),
    );
  });

  it.skipIf(!hasCompose)('restarts both services and probes /healthz for a 200', { timeout: 30_000 }, () => {
    const config = composeConfig();
    expect(config.services.app?.restart).toBe('unless-stopped');
    expect(config.services.caddy?.restart).toBe('unless-stopped');
    const healthcheck = (config.services.app?.healthcheck?.test ?? []).join(' ');
    expect(healthcheck).toContain('/healthz');
    expect(healthcheck).toContain('status === 200');
  });

  it.skipIf(!hasCompose)('forwards DEV_AUTH so the production guard can refuse it', { timeout: 30_000 }, () => {
    const unset = { ...process.env };
    delete unset.DEV_AUTH;
    expect(composeConfig(unset).services.app?.environment?.DEV_AUTH).toBe('0');

    const enabled = composeConfig({ ...process.env, DEV_AUTH: '1' }).services.app?.environment ?? {};
    expect(enabled.NODE_ENV).toBe('production');
    expect(enabled.DEV_AUTH).toBe('1');
    expect(() => loadConfig(enabled)).toThrow('DEV_AUTH is not allowed in production');
  });

  it.skipIf(!hasCompose)('takes DEV_AUTH from a .env file, not just the shell', { timeout: 30_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'repoint-env-'));
    try {
      const envFile = join(dir, '.env');
      writeFileSync(envFile, 'DEV_AUTH=1\n');
      // The shell wins over --env-file, so the operator variable must be absent there.
      const shell = { ...process.env };
      delete shell.DEV_AUTH;

      const environment = composeConfig(shell, envFile).services.app?.environment ?? {};
      expect(environment.DEV_AUTH).toBe('1');
      expect(environment.NODE_ENV).toBe('production');
      expect(() => loadConfig(environment)).toThrow('DEV_AUTH is not allowed in production');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('compose file contract', () => {
  it('requires no interpolation that would break `docker compose config` without a .env', () => {
    expect(composeFile).not.toMatch(/\$\{[^}]*:\?/);
  });

  it('mounts app_data at /data', () => {
    expect(composeFile).toContain('app_data:/data');
  });

  it('forwards DEV_AUTH with a production-safe default', () => {
    expect(composeFile).toMatch(/^\s+DEV_AUTH: \$\{DEV_AUTH:-0\}$/m);
  });
});

describe('Caddyfile', () => {
  it('serves the production host and proxies to the app', () => {
    expect(caddyfile).toContain('repoint.techa.pro');
    expect(caddyfile).toContain('reverse_proxy app:3000');
  });

  it('keeps access logs off so visitor addresses are never written', () => {
    const activeLines = caddyfile.split('\n').filter((line) => !line.trim().startsWith('#'));
    expect(activeLines.some((line) => /^\s*log\b/.test(line))).toBe(false);
  });
});

describe('.env.example', () => {
  // The PRD config table (section 9.2).
  const PRD_VARIABLES = [
    'BASE_URL',
    'PORT',
    'DATABASE_PATH',
    'GITHUB_CLIENT_ID',
    'GITHUB_CLIENT_SECRET',
    'SESSION_SECRET',
    'IP_HASH_SECRET',
    'RETENTION_DAYS',
    'FREE_LINK_LIMIT',
    'FREE_REPOINT_LIMIT',
    'TRUST_PROXY',
    'DEV_AUTH',
  ];

  function entries(): [string, string][] {
    return envExample
      .split('\n')
      .filter((line) => /^[A-Z0-9_]+=/.test(line))
      .map((line) => {
        const separator = line.indexOf('=');
        return [line.slice(0, separator), line.slice(separator + 1)];
      });
  }

  it('declares every PRD variable', () => {
    const names = entries().map(([name]) => name);
    for (const name of PRD_VARIABLES) expect(names, name).toContain(name);
  });

  it('holds placeholders, never a real token or private key', () => {
    for (const [name, value] of entries()) {
      expect(value, name).not.toMatch(/^(ghp_|gho_|github_pat_|sk-|-----BEGIN)/);
      expect(value, name).not.toMatch(/^[0-9a-f]{40,}$/i);
      expect(value.length, name).toBeLessThan(64);
    }
  });
});

describe('Dockerfile', () => {
  it('is multi-stage and runs unprivileged on port 3000', () => {
    expect(dockerfile.match(/^FROM /gm)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(dockerfile).toMatch(/^USER node$/m);
    expect(dockerfile).toMatch(/^EXPOSE 3000$/m);
    expect(dockerfile).toMatch(/^CMD \["node", "dist\/server\.js"\]$/m);
  });
});

/**
 * Backticked ALL_CAPS names in a markdown section. `NAME=value` mentions are
 * examples (`NODE_ENV=production`, `DEV_AUTH=1`), not list entries.
 */
function envNamesInSection(markdown: string, heading: string): string[] {
  const headingMatch = new RegExp(`^## ${heading}$`, 'm').exec(markdown);
  if (headingMatch === null) throw new Error(`missing "## ${heading}" section`);
  const rest = markdown.slice(headingMatch.index + headingMatch[0].length);
  const end = rest.search(/^## /m);
  const section = end === -1 ? rest : rest.slice(0, end);
  const names = [...section.matchAll(/`([A-Z][A-Z0-9_]+)`(?!\s*=)/g)]
    .map((match) => match[1])
    .filter((name): name is string => name !== undefined);
  return [...new Set(names)].sort();
}

function tsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return tsFiles(path);
    return entry.isFile() && entry.name.endsWith('.ts') ? [path] : [];
  });
}

/** Names declared in .env.example; a commented `# NAME=` still counts as documented. */
function documentedEnvNames(): string[] {
  return [...new Set([...envExample.matchAll(/^#?\s*([A-Z][A-Z0-9_]*)=/gm)].map((match) => match[1]))]
    .filter((name): name is string => name !== undefined)
    .sort();
}

describe('environment documentation', () => {
  const documented = documentedEnvNames();
  const sourceText = [...tsFiles(join(REPO_ROOT, 'src')), ...tsFiles(join(REPO_ROOT, 'scripts'))]
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');

  it('reads every documented variable in src/ or scripts/', () => {
    // Guard against a vacuous pass: the scan must see a known variable.
    expect(documented).toContain('DATABASE_PATH');
    for (const name of documented) expect(new RegExp(`\\b${name}\\b`).test(sourceText), name).toBe(true);
  });

  it('interpolates only documented variables in docker-compose.yml', () => {
    const interpolated = [
      ...new Set([...composeFile.matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)].map((match) => match[1])),
    ].filter((name): name is string => name !== undefined);
    expect(interpolated.length).toBeGreaterThan(0);
    expect(interpolated.filter((name) => !documented.includes(name))).toEqual([]);
  });

  it('gives every documented variable a docker-compose.yml entry', () => {
    for (const name of documented) expect(composeFile, name).toMatch(new RegExp(`^\\s+${name}: `, 'm'));
  });

  it.skipIf(!hasCompose)('resolves every documented variable in the app container', { timeout: 30_000 }, () => {
    const environment = composeConfig().services.app?.environment ?? {};
    for (const name of documented) expect(environment[name], name).toBeDefined();
  });

  it('keeps the README and AGENTS environment lists in step with .env.example', () => {
    const sections = [
      envNamesInSection(README, 'Environment'),
      envNamesInSection(AGENTS, 'Environment and secrets'),
    ];
    for (const names of sections) {
      expect(names.filter((name) => !documented.includes(name))).toEqual([]);
      expect(names).toEqual(expect.arrayContaining(documented.filter((name) => name !== 'NODE_ENV')));
    }
  });

  it('AGENTS.md names every environment variable README documents', () => {
    expect(envNamesInSection(AGENTS, 'Environment and secrets')).toEqual(
      envNamesInSection(README, 'Environment'),
    );
  });
});
