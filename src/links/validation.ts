export const MAX_TARGET_LENGTH = 2048;

// Schemes such as javascript: and data: are rejected by the protocol check;
// this also keeps newlines and NUL out of a value that later becomes a header.
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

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
