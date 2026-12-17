export const SLUG_PATTERN = /^[a-z0-9-]{3,40}$/;

// Route names a link must never shadow.
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  'healthz',
  'dev-login',
  'dashboard',
  'docs',
  'api',
  'auth',
  'login',
  'logout',
  'admin',
  'static',
  'css',
  'js',
  'favicon.ico',
  'robots.txt',
  'manage',
]);

export function isValidSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug) && !RESERVED_SLUGS.has(slug);
}

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function isHttpUrl(value: string): boolean {
  if (CONTROL_CHARS.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}
