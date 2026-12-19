import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ejs from 'ejs';
import type { FastifyReply, FastifyRequest } from 'fastify';

/**
 * A request-scoped page renderer: the caller supplies the request so the
 * renderer can resolve identity, and the reply so a refreshed session cookie
 * rides on the same response.
 */
export type HtmlPageRenderer = (
  request: FastifyRequest,
  reply: FastifyReply,
  name: string,
  data?: Record<string, unknown>,
) => string;

const VIEWS_DIR = fileURLToPath(new URL('../../views', import.meta.url));
const DASHBOARD_DIR = fileURLToPath(new URL('../dashboard', import.meta.url));
const LAYOUT_FILE = join(DASHBOARD_DIR, 'layout.ejs');

function renderFile(filename: string, data: Record<string, unknown>, root: string): string {
  const template = readFileSync(filename, 'utf8');
  return ejs.render(template, data, { filename, root });
}

/** Injects a page body into the shared app shell from src/dashboard/layout.ejs. */
function renderWithLayout(
  filename: string,
  root: string,
  data: Record<string, unknown>,
): string {
  const model = {
    signedIn: false,
    current: '',
    user: null,
    devAuth: false,
    csrfToken: '',
    action: null,
    ...data,
  };
  const content = renderFile(filename, model, root);
  return renderFile(LAYOUT_FILE, { ...model, content }, DASHBOARD_DIR);
}

/**
 * Renders a page body from views/. `content` is HTML from our own escaped
 * templates, never user input.
 */
export function renderView(name: string, data: Record<string, unknown> = {}): string {
  return renderWithLayout(join(VIEWS_DIR, `${name}.ejs`), VIEWS_DIR, data);
}

/**
 * Renders a dashboard-owned page body (src/dashboard/links/) so its partials
 * ship with the dashboard code in the production image.
 */
export function renderDashboardPage(name: string, data: Record<string, unknown> = {}): string {
  return renderWithLayout(join(DASHBOARD_DIR, `${name}.ejs`), DASHBOARD_DIR, data);
}
