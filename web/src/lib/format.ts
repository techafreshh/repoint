/** `YYYY-MM-DD HH:mm UTC` for mono metadata; null when absent or unparseable. */
export function formatTimestamp(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (part: number): string => String(part).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`
  );
}

/**
 * `YYYY-MM-DDTHH:mm[:ss[.sss]]` for a datetime-local control, in UTC. Seconds
 * and a non-zero fraction are kept: dropping them would silently shrink the
 * range and exclude a hit that just happened.
 */
export function dateTimeInputValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part: number, length = 2): string => String(part).padStart(length, '0');
  const minute =
    `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
  const seconds = date.getUTCSeconds();
  const ms = date.getUTCMilliseconds();
  if (seconds === 0 && ms === 0) return minute;
  const second = `${minute}:${pad(seconds)}`;
  return ms === 0 ? second : `${second}.${pad(ms, 3).replace(/0+$/, '')}`;
}

/** `YYYY-MM-DD HH:MM:SS UTC` - seconds matter for a 30-second dedupe window. */
export function formatHitTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (part: number): string => String(part).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC`
  );
}

/** The stored hash is already 16 hex chars; the table shows a prefix, the export the rest. */
export function truncateVisitorHash(hash: string | null): string {
  if (!hash) return '-';
  return hash.length > 8 ? `${hash.slice(0, 8)}…` : hash;
}

/** datetime-local is zone-less; the product reads it as UTC, so append Z. */
export function dateTimeInputToUtcIso(value: string): string | null {
  if (!value) return null;
  const withSeconds = value.length === 16 ? `${value}:00` : value;
  const date = new Date(`${withSeconds}Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function count(value: number): string {
  return value.toLocaleString('en-US');
}
