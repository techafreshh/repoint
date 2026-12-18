import { randomInt } from 'node:crypto';

/**
 * One testable grammar: 3-40 characters of [a-z0-9-], no leading or trailing
 * hyphen. Callers normalize case first, so the pattern itself is strict.
 */
export const SLUG_PATTERN = /^(?=.{3,40}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])$/;

// Route names a link must never shadow: the issue's list plus paths this app
// actually serves (docs is a page, css/js/robots.txt/favicon.ico are assets).
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  'healthz',
  'auth',
  'api',
  'dashboard',
  'admin',
  'static',
  'favicon',
  'favicon.ico',
  'manage',
  'login',
  'logout',
  'links',
  'dev-login',
  'docs',
  'css',
  'js',
  'robots.txt',
]);

export type SlugError = 'invalid_slug' | 'reserved_slug';

export type SlugResult = { ok: true; slug: string } | { ok: false; error: SlugError };

export const GENERATED_SLUG_LENGTH = 8;
const GENERATED_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/**
 * Case is the only normalization: surrounding whitespace stays invalid.
 *
 * Lowercasing on write is necessary but not sufficient: a row may keep its
 * original case (legacy data, direct SQL), so every SQL lookup must compare
 * with the same NOCASE collation as links_slug_nocase_idx (migration 002).
 * A binary lookup would leave a mixed-case slug uniquely reserved yet
 * unreachable at its lowercase URL.
 */
export function normalizeSlug(raw: string): string {
  return raw.toLowerCase();
}

export function parseSlug(raw: string): SlugResult {
  const slug = normalizeSlug(raw);
  if (!SLUG_PATTERN.test(slug)) return { ok: false, error: 'invalid_slug' };
  if (RESERVED_SLUGS.has(slug)) return { ok: false, error: 'reserved_slug' };
  return { ok: true, slug };
}

/** Random 8-character slug; collision retries belong to the creation service. */
export function generateSlug(): string {
  let slug: string;
  do {
    slug = '';
    for (let index = 0; index < GENERATED_SLUG_LENGTH; index += 1) {
      slug += GENERATED_ALPHABET.charAt(randomInt(GENERATED_ALPHABET.length));
    }
  } while (RESERVED_SLUGS.has(slug));
  return slug;
}
