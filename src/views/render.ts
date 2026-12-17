import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ejs from 'ejs';

const VIEWS_DIR = fileURLToPath(new URL('../../views', import.meta.url));
const DASHBOARD_DIR = fileURLToPath(new URL('../dashboard', import.meta.url));
const LAYOUT_FILE = join(DASHBOARD_DIR, 'layout.ejs');

function renderFile(filename: string, data: Record<string, unknown>, root: string): string {
  const template = readFileSync(filename, 'utf8');
  return ejs.render(template, data, { filename, root });
}

/**
 * Renders a page body from views/ and injects it into the shared app shell from
 * src/dashboard/layout.ejs. The shell lives next to the dashboard code it
 * belongs to; `content` is HTML from our own escaped templates, never user
 * input.
 */
export function renderView(name: string, data: Record<string, unknown> = {}): string {
  const model = { signedIn: false, current: '', user: null, devAuth: false, csrfToken: '', ...data };
  const content = renderFile(join(VIEWS_DIR, `${name}.ejs`), model, VIEWS_DIR);
  return renderFile(LAYOUT_FILE, { ...model, content }, DASHBOARD_DIR);
}
