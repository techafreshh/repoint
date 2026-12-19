/** `YYYY-MM-DD HH:mm UTC` for mono metadata; null when absent or unparseable. */
export function formatTimestamp(value: string | null): string | null {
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
 * `YYYY-MM-DDTHH:mm[:ss[.sss]]` for a native datetime-local input, in UTC.
 * This is the normalized HTML form: zero seconds and a zero fraction are
 * omitted, and the fraction is as short as possible.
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
