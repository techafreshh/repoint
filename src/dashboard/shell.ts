import { csrfTokenFor } from '../auth/csrf.js';
import { resolveRequestSession, type ResolvedSession } from '../auth/session.js';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { renderView, type HtmlPageRenderer } from '../views/render.js';

export interface ShellDeps {
  db: Db;
  config: Config;
}

/** The shell needs the same navigation/identity model on every page. */
export function shellModel(session: ResolvedSession | null, deps: ShellDeps, current: string) {
  return {
    signedIn: Boolean(session),
    user: session?.user ?? null,
    devAuth: deps.config.devAuth,
    current,
    csrfToken: session ? csrfTokenFor(deps.config.sessionSecret, session.token) : '',
  };
}

/**
 * Renders any view inside the shared shell with the caller's real session.
 * Error pages (404/410/403) use this so they keep the same identity and
 * navigation as normal pages instead of claiming a signed-in visitor is out.
 */
export function createShellPageRenderer(deps: ShellDeps): HtmlPageRenderer {
  return (request, reply, name, data = {}) =>
    renderView(name, {
      ...shellModel(resolveRequestSession(request, reply, deps), deps, ''),
      ...data,
    });
}
