import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../../src', import.meta.url));
const DASHBOARD = join(SRC, 'dashboard');
/** Transport and domain layers: the dashboard may import them, never the reverse. */
const GUARDED = ['api', 'hits', 'links'] as const;

const SPECIFIER = /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g;

function tsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return tsFiles(path);
    return entry.isFile() && entry.name.endsWith('.ts') ? [path] : [];
  });
}

function relativeImports(file: string): { specifier: string; resolved: string }[] {
  const source = readFileSync(file, 'utf8');
  return [...source.matchAll(SPECIFIER)]
    .map((match) => match[1])
    .filter((specifier): specifier is string =>
      specifier !== undefined && specifier.startsWith('.'),
    )
    .map((specifier) => ({ specifier, resolved: resolve(dirname(file), specifier) }));
}

describe('layer boundaries', () => {
  it.each(GUARDED)('src/%s never imports the dashboard', (layer) => {
    const files = tsFiles(join(SRC, layer));
    expect(files.length).toBeGreaterThan(0);

    const imports = files.flatMap((file) =>
      relativeImports(file).map((entry) => ({ file: relative(SRC, file), ...entry })),
    );
    // Guard against a vacuous pass: the scan must actually see relative imports.
    expect(imports.length).toBeGreaterThan(0);

    const violations = imports
      .filter(({ resolved }) => resolved === DASHBOARD || resolved.startsWith(`${DASHBOARD}${sep}`))
      .map(({ file, specifier }) => `${file}: ${specifier}`);
    expect(violations).toEqual([]);
  });
});
