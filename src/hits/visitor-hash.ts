import { createHmac } from 'node:crypto';

const DAY_MS = 24 * 60 * 60 * 1000;

function utcDayStart(at: number): number {
  return Math.floor(at / DAY_MS) * DAY_MS;
}

/**
 * The salt rotates at UTC midnight, so one day's visitor hashes cannot be
 * correlated with another day's activity. The raw address and the salt are
 * never stored; only the truncated HMAC below reaches the database.
 */
export function dailySalt(secret: string, at = Date.now()): string {
  const day = new Date(utcDayStart(at)).toISOString().slice(0, 10);
  return createHmac('sha256', secret).update(day).digest('hex');
}

/**
 * 16 hex characters of HMAC-SHA256(dailySalt, address + UA family). The
 * separator keeps an address that ends in a family-like token unambiguous.
 */
export function visitorHash(secret: string, ip: string, uaFamily: string, at = Date.now()): string {
  return createHmac('sha256', dailySalt(secret, at))
    .update(`${ip}|${uaFamily}`)
    .digest('hex')
    .slice(0, 16);
}

export interface VisitorHashes {
  /** The identity stored on the hit row: the current UTC day's hash. */
  current: string;
  /** Hashes the dedupe window may compare: current, plus yesterday's across midnight. */
  lookup: readonly string[];
}

/**
 * The stored identity always rotates at midnight, but a dedupe window that
 * reaches across it also needs the previous day's hash: without it, a repeat
 * seconds after midnight would look like a fresh visitor. That hash is
 * derived here for the lookup only and is never written, logged or exported.
 */
export function visitorHashesInWindow(
  secret: string,
  ip: string,
  uaFamily: string,
  at: number,
  windowMs: number,
): VisitorHashes {
  const current = visitorHash(secret, ip, uaFamily, at);
  const lookup =
    at - windowMs < utcDayStart(at)
      ? [current, visitorHash(secret, ip, uaFamily, at - DAY_MS)]
      : [current];
  return { current, lookup };
}
