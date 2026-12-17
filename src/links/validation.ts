export const MAX_TARGET_LENGTH = 2048;

// Schemes such as javascript: and data: are rejected by the protocol check;
// this also keeps newlines and NUL out of a value that later becomes a header.
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

// A date-time with an explicit zone. Date-only and offset-less strings are
// ambiguous local times, so they are rejected rather than guessed.
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

export type TargetError = 'invalid_target';

export type TargetResult = { ok: true; url: string } | { ok: false; error: TargetError };

/**
 * Validates an http(s) target and returns its serialized form: href
 * percent-encodes non-ASCII and IDNA-encodes the host, so it is safe to echo
 * in a Location header.
 */
export function validateTarget(raw: string): TargetResult {
  const value = raw.trim();
  if (value.length === 0 || value.length > MAX_TARGET_LENGTH || CONTROL_CHARS.test(value)) {
    return { ok: false, error: 'invalid_target' };
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, error: 'invalid_target' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, error: 'invalid_target' };
  }
  return { ok: true, url: url.href };
}

export type ExpiresAtError = 'invalid_expires_at';

export type ExpiresAtResult =
  | { ok: true; expiresAt: string | null }
  | { ok: false; error: ExpiresAtError };

/** Accepts null, absent, or an ISO-8601 date-time; stores normalized UTC. */
export function parseExpiresAt(raw: unknown): ExpiresAtResult {
  if (raw === undefined || raw === null) return { ok: true, expiresAt: null };
  if (typeof raw !== 'string' || !ISO_DATE_TIME.test(raw)) {
    return { ok: false, error: 'invalid_expires_at' };
  }

  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return { ok: false, error: 'invalid_expires_at' };
  return { ok: true, expiresAt: new Date(ms).toISOString() };
}
