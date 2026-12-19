// A date-time with an explicit zone. Date-only and offset-less strings are
// ambiguous local times, so they are rejected rather than guessed. The fields
// are captured so impossible calendar values can be rejected before Date.parse
// silently rolls them forward.
const ISO_DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

export type ExpiresAtError = 'invalid_expiry';

export type ExpiresAtResult =
  | { ok: true; expiresAt: string | null }
  | { ok: false; error: ExpiresAtError };

/** How a stored expiry reads at one instant: absent, still ahead, or already past. */
export type ExpiryState = 'none' | 'scheduled' | 'expired';

/**
 * True when the written fields survive a UTC round-trip. Date.parse turns
 * 2030-02-31 into 2030-03-03 and 24:00 into the next midnight, so a strict
 * validator has to check the calendar before trusting it. The zone is
 * irrelevant here: only the fields exactly as written are validated.
 */
function isRealCalendarTime(match: RegExpExecArray): boolean {
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? '00');

  // setUTCFullYear (not Date.UTC) so years below 100 are not shifted to 19xx.
  const probe = new Date(0);
  probe.setUTCFullYear(year, month - 1, day);
  probe.setUTCHours(hour, minute, second, 0);
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day &&
    probe.getUTCHours() === hour &&
    probe.getUTCMinutes() === minute &&
    probe.getUTCSeconds() === second
  );
}

/**
 * Accepts null/absent (no expiry) or an ISO-8601 instant strictly in the future,
 * normalized to UTC. Past and exactly-now values are rejected here so the rule
 * has one home shared by the route, the form and any direct API caller.
 */
export function parseExpiresAt(raw: unknown, now: Date = new Date()): ExpiresAtResult {
  if (raw === undefined || raw === null) return { ok: true, expiresAt: null };
  if (typeof raw !== 'string') return { ok: false, error: 'invalid_expiry' };

  const match = ISO_DATE_TIME.exec(raw);
  if (!match || !isRealCalendarTime(match)) {
    return { ok: false, error: 'invalid_expiry' };
  }

  const ms = Date.parse(raw);
  if (!Number.isFinite(ms) || ms <= now.getTime()) {
    return { ok: false, error: 'invalid_expiry' };
  }
  return { ok: true, expiresAt: new Date(ms).toISOString() };
}

/**
 * Classifies a stored value. A non-null value that cannot be read counts as
 * expired: serving a link whose expiry is untrustworthy is the unsafe choice.
 */
export function expiryState(
  expiresAt: string | null | undefined,
  now: Date = new Date(),
): ExpiryState {
  if (expiresAt === undefined || expiresAt === null) return 'none';
  const ms = Date.parse(expiresAt);
  if (!Number.isFinite(ms)) return 'expired';
  return ms <= now.getTime() ? 'expired' : 'scheduled';
}

/** True when the link must stop serving at `now`; an unreadable value fails closed. */
export function isExpired(expiresAt: string | null | undefined, now: Date = new Date()): boolean {
  return expiryState(expiresAt, now) === 'expired';
}
