import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_PATH: z.string().min(1).default('./data/repoint.db'),
  BASE_URL: z.string().optional(),
  // An empty value means "not configured", not "the empty secret".
  SESSION_SECRET: z.preprocess((value) => (value === '' ? undefined : value), z.string().min(16).optional()),
  IP_HASH_SECRET: z.preprocess((value) => (value === '' ? undefined : value), z.string().min(16).optional()),
  CREATE_RATE_LIMIT: z.coerce.number().int().positive().default(10),
  GITHUB_CLIENT_ID: z.string().trim().optional(),
  GITHUB_CLIENT_SECRET: z.string().trim().optional(),
  DEV_AUTH: z.string().optional(),
  LOADTEST_SKIP_HITS: z.string().optional(),
  TRUST_PROXY: z.string().optional(),
  RETENTION_DAYS: z.coerce.number().int().positive().default(30),
  FREE_LINK_LIMIT: z.coerce.number().int().nonnegative().default(1),
  FREE_REPOINT_LIMIT: z.coerce.number().int().nonnegative().default(3),
  ADMIN_GITHUB_LOGINS: z.string().default(''),
});

export interface Config {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databasePath: string;
  baseUrl: string;
  sessionSecret: string;
  ipHashSecret: string;
  createRateLimit: number;
  githubClientId: string;
  githubClientSecret: string;
  devAuth: boolean;
  loadtestSkipHits: boolean;
  trustProxy: boolean;
  retentionDays: number;
  freeLinkLimit: number;
  freeRepointLimit: number;
  adminGithubLogins: string[];
}

// A clean clone must boot without a .env, but no secret value belongs in source.
// These fallbacks are development/test only, generated once per process, so dev
// sessions and visitor hashes do not survive a restart; production refuses to
// boot without an explicit value for either.
const EPHEMERAL_SESSION_SECRET = randomBytes(32).toString('hex');
// Independent of SESSION_SECRET so rotating sessions does not reset rate-limit keys.
const EPHEMERAL_IP_HASH_SECRET = randomBytes(32).toString('hex');

export function parseBooleanFlag(value: string | undefined, name: string): boolean {
  if (value === undefined || value === '' || value === '0' || value === 'false') return false;
  if (value === '1' || value === 'true') return true;
  throw new Error(`${name} must be one of 1, 0, true or false`);
}

function normalizeBaseUrl(raw: string | undefined, port: number): string {
  const value = (raw ?? `http://localhost:${port}`).replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('BASE_URL must be an absolute http(s) URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('BASE_URL must be an absolute http(s) URL');
  }
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    // Retention is destructive, so its failure must name the variable an
    // operator has to fix instead of hiding in the generic issue list.
    if (parsed.error.issues.some((issue) => issue.path[0] === 'RETENTION_DAYS')) {
      throw new Error('invalid RETENTION_DAYS: must be a positive integer');
    }
    throw new Error(`Invalid environment: ${parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')}`);
  }
  const data = parsed.data;
  const devAuth = parseBooleanFlag(data.DEV_AUTH, 'DEV_AUTH');
  const loadtestSkipHits = parseBooleanFlag(data.LOADTEST_SKIP_HITS, 'LOADTEST_SKIP_HITS');

  // Checked before SESSION_SECRET so the failure names the real problem: the
  // dev bypass and the load-test switch must never be reachable in production.
  if (data.NODE_ENV === 'production' && devAuth) {
    throw new Error('DEV_AUTH is not allowed in production');
  }
  if (data.NODE_ENV === 'production' && loadtestSkipHits) {
    throw new Error('LOADTEST_SKIP_HITS is not allowed in production');
  }
  // Production must never run on an invented secret: the per-process fallback
  // silently resets rate-limit buckets and visitor hashes on every restart, so
  // a missing one is a boot failure, not a warning.
  if (data.NODE_ENV === 'production') {
    const missingSecrets = [
      data.SESSION_SECRET === undefined ? 'SESSION_SECRET' : null,
      data.IP_HASH_SECRET === undefined ? 'IP_HASH_SECRET' : null,
    ].filter((name): name is string => name !== null);
    if (missingSecrets.length > 0) {
      throw new Error(
        `${missingSecrets.join(' and ')} ${missingSecrets.length === 1 ? 'is' : 'are'} required when NODE_ENV=production`,
      );
    }
  }

  return {
    nodeEnv: data.NODE_ENV,
    port: data.PORT,
    databasePath: data.DATABASE_PATH,
    baseUrl: normalizeBaseUrl(data.BASE_URL, data.PORT),
    sessionSecret: data.SESSION_SECRET ?? EPHEMERAL_SESSION_SECRET,
    ipHashSecret: data.IP_HASH_SECRET ?? EPHEMERAL_IP_HASH_SECRET,
    createRateLimit: data.CREATE_RATE_LIMIT,
    githubClientId: data.GITHUB_CLIENT_ID ?? '',
    githubClientSecret: data.GITHUB_CLIENT_SECRET ?? '',
    devAuth,
    loadtestSkipHits,
    trustProxy: parseBooleanFlag(data.TRUST_PROXY, 'TRUST_PROXY'),
    retentionDays: data.RETENTION_DAYS,
    freeLinkLimit: data.FREE_LINK_LIMIT,
    freeRepointLimit: data.FREE_REPOINT_LIMIT,
    adminGithubLogins: data.ADMIN_GITHUB_LOGINS.split(',').map((login) => login.trim()).filter(Boolean),
  };
}

/**
 * The only setting a migration needs. Operators run `npm run migrate` during
 * an incident, so an unrelated broken value must not block the database fix.
 */
export function loadDatabasePath(env: NodeJS.ProcessEnv): string {
  const parsed = envSchema.pick({ DATABASE_PATH: true }).safeParse(env);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`Invalid environment: DATABASE_PATH: ${issue?.message ?? 'invalid'}`);
  }
  return parsed.data.DATABASE_PATH;
}

export function loadEnvFile(path = '.env'): void {
  if (existsSync(path)) process.loadEnvFile(path);
}
