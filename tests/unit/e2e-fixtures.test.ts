import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const TESTS = fileURLToPath(new URL('..', import.meta.url));
const HELPER = join(TESTS, 'helpers', 'repoint.ts');
const E2E = join(TESTS, 'e2e');

/** Page fixtures with exactly one home: the shared Playwright helper. */
const FIXTURES = ['signIn', 'createLink', 'uniqueSlug', 'csrfToken', 'repointViaApi'];

const specs = readdirSync(E2E)
  .filter((name) => name.endsWith('.spec.ts'))
  .map((name) => join(E2E, name));

function declares(source: string, name: string): boolean {
  return new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(|(?:const|let)\\s+${name}\\s*=`).test(
    source,
  );
}

describe('e2e fixtures', () => {
  it('has specs to scan', () => {
    expect(specs.length).toBeGreaterThan(0);
  });

  it.each(FIXTURES)('%s is declared only in tests/helpers/repoint.ts', (name) => {
    const declaring = [HELPER, ...specs]
      .filter((file) => declares(readFileSync(file, 'utf8'), name))
      .map((file) => relative(TESTS, file));
    expect(declaring).toEqual([join('helpers', 'repoint.ts')]);
  });
});
