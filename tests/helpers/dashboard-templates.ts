import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

const DASHBOARD_DIR = fileURLToPath(new URL('../../src/dashboard', import.meta.url));

function ejsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return ejsFiles(path);
    return entry.name.endsWith('.ejs') ? [path] : [];
  });
}

/**
 * Every dashboard template in one string, so a view-model field counts as
 * rendered no matter which partial renders it.
 */
export function dashboardTemplateSource(): string {
  return ejsFiles(DASHBOARD_DIR)
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Fails for a view-model field no template references as `<root>.<field>` -
 * the dead-presentation-field class issue #32 reported.
 */
export function expectFieldsRendered<Model extends object>(
  model: Model,
  root: string,
  source: string,
): void {
  for (const field of Object.keys(model)) {
    const reference = new RegExp(`\\b${escapeRegExp(root)}\\.${escapeRegExp(field)}\\b`);
    expect(source, `${root}.${field} is computed but never rendered`).toMatch(reference);
  }
}
