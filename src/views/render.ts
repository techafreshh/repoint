import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ejs from 'ejs';

const VIEWS_DIR = fileURLToPath(new URL('../../views', import.meta.url));

export function renderView(name: string, data: Record<string, unknown> = {}): string {
  const filename = join(VIEWS_DIR, `${name}.ejs`);
  const template = readFileSync(filename, 'utf8');
  // Shared shell defaults so a page never has to pass navigation state it
  // does not have (e.g. the 404 rendered by the redirect leaf).
  const model = { signedIn: false, current: '', ...data };
  return ejs.render(template, model, { filename, root: VIEWS_DIR });
}
