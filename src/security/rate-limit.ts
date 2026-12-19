import { createHmac } from 'node:crypto';
import type { FastifyReply } from 'fastify';

/** Auth attempts per address: the issue names no env var, so these are policy constants. */
export const AUTH_ATTEMPT_LIMIT = 30;
export const AUTH_ATTEMPT_WINDOW_MS = 15 * 60_000;
export const CREATE_LINK_WINDOW_MS = 60 * 60_000;
/** Session mutations are auth-adjacent, so they mirror the auth-attempt policy. */
export const SESSION_MUTATION_LIMIT = 30;
export const SESSION_MUTATION_WINDOW_MS = 15 * 60_000;

const MAX_BUCKETS = 10_000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RateLimits {
  createLink(userId: number): RateLimitResult;
  authAttempt(ip: string): RateLimitResult;
  sessionMutationByAddress(ip: string): RateLimitResult;
  sessionMutationByAccount(userId: number): RateLimitResult;
}

export interface RateLimitsOptions {
  secret: string;
  createLimit: number;
  authLimit?: number;
  sessionMutationLimit?: number;
  now?: () => number;
  maxBuckets?: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * The salt rotates at UTC midnight, so a key observed on one day cannot be
 * correlated with another day's activity.
 */
export function dailySalt(secret: string, at = Date.now()): string {
  const day = new Date(Math.floor(at / DAY_MS) * DAY_MS).toISOString().slice(0, 10);
  return createHmac('sha256', secret).update(`rate-limit:${day}`).digest('hex');
}

/**
 * 16 hex characters of HMAC-SHA256(dailySalt, address). The raw address is
 * never a map key, a log field or a response value.
 */
export function rateLimitKey(ip: string, secret: string, at = Date.now()): string {
  return createHmac('sha256', dailySalt(secret, at)).update(ip).digest('hex').slice(0, 16);
}

function prune(buckets: Map<string, Bucket>, now: number, maxBuckets: number): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  // Still full: evict insertion order (the oldest keys) rather than grow
  // without bound. A live entry losing its window is a limit reset, not a leak.
  while (buckets.size >= maxBuckets) {
    const oldest = buckets.keys().next().value;
    if (oldest === undefined) break;
    buckets.delete(oldest);
  }
}

function take(
  buckets: Map<string, Bucket>,
  key: string,
  limit: number,
  windowMs: number,
  now: number,
  maxBuckets: number,
): RateLimitResult {
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    if (!buckets.has(key) && buckets.size >= maxBuckets) prune(buckets, now, maxBuckets);
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.count += 1;

  const allowed = bucket.count <= limit;
  return {
    allowed,
    limit,
    remaining: Math.max(0, limit - bucket.count),
    retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
  };
}

/**
 * One fixed-window limiter, three policies: link creation per account, auth
 * attempts per daily-salted address and session mutations per address or
 * account. In-memory is deliberate - v1 has one process and no second store.
 */
export function createRateLimits(options: RateLimitsOptions): RateLimits {
  const clock = options.now ?? Date.now;
  const authLimit = options.authLimit ?? AUTH_ATTEMPT_LIMIT;
  const sessionMutationLimit = options.sessionMutationLimit ?? SESSION_MUTATION_LIMIT;
  const maxBuckets = options.maxBuckets ?? MAX_BUCKETS;
  const linkBuckets = new Map<string, Bucket>();
  const authBuckets = new Map<string, Bucket>();
  const sessionBuckets = new Map<string, Bucket>();

  return {
    createLink(userId: number): RateLimitResult {
      return take(linkBuckets, `account:${userId}`, options.createLimit, CREATE_LINK_WINDOW_MS, clock(), maxBuckets);
    },
    authAttempt(ip: string): RateLimitResult {
      const now = clock();
      return take(
        authBuckets,
        `auth:${rateLimitKey(ip, options.secret, now)}`,
        authLimit,
        AUTH_ATTEMPT_WINDOW_MS,
        now,
        maxBuckets,
      );
    },
    sessionMutationByAddress(ip: string): RateLimitResult {
      const now = clock();
      return take(
        sessionBuckets,
        `session-ip:${rateLimitKey(ip, options.secret, now)}`,
        sessionMutationLimit,
        SESSION_MUTATION_WINDOW_MS,
        now,
        maxBuckets,
      );
    },
    sessionMutationByAccount(userId: number): RateLimitResult {
      return take(
        sessionBuckets,
        `session-account:${userId}`,
        sessionMutationLimit,
        SESSION_MUTATION_WINDOW_MS,
        clock(),
        maxBuckets,
      );
    },
  };
}

/** The 429 body: JSON stays the default, browser-facing routes pass a rendered page. */
export interface RateLimitedBody {
  html?: string;
}

/** Humanized window for page copy; the exact seconds stay in the Retry-After header. */
export function formatRetryWindow(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? '' : 's'}`;
  const minutes = Math.ceil(seconds / 60);
  return `about ${minutes} minute${minutes === 1 ? '' : 's'}`;
}

/** The single 429 shape: no address, no bucket key, just the limit outcome. */
export function sendRateLimited(
  reply: FastifyReply,
  result: RateLimitResult,
  body: RateLimitedBody = {},
): FastifyReply {
  reply.code(429).header('retry-after', String(result.retryAfterSeconds)).header('cache-control', 'no-store');
  return body.html === undefined
    ? reply.send({ error: 'rate_limited' })
    : reply.type('text/html').send(body.html);
}
