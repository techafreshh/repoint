import { createHmac } from 'node:crypto';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The salt rotates at UTC midnight, so one day's visitor hashes cannot be
 * correlated with another day's activity. The raw address and the salt are
 * never stored; only the truncated HMAC below reaches the database.
 */
export function dailySalt(secret: string, at = Date.now()): string {
  const day = new Date(Math.floor(at / DAY_MS) * DAY_MS).toISOString().slice(0, 10);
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
