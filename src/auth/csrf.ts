import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Config } from '../config.js';
import type { HtmlPageRenderer } from '../views/render.js';
import { SESSION_COOKIE } from './session.js';

/** Header and form field the browser may present the token in. */
export const CSRF_HEADER = 'x-csrf-token';
export const CSRF_FIELD = '_csrf';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Stateless token bound to the session token: the server can always recompute
 * it, so there is nothing to store or rotate.
 */
export function csrfTokenFor(secret: string, sessionToken: string): string {
  return createHmac('sha256', secret).update(`csrf:${sessionToken}`).digest('base64url');
}

/** Constant-time compare with a length guard: timingSafeEqual throws on unequal lengths. */
export function verifyCsrfToken(
  secret: string,
  sessionToken: string,
  presented: string | undefined,
): boolean {
  if (!presented) return false;
  const expected = Buffer.from(csrfTokenFor(secret, sessionToken));
  const actual = Buffer.from(presented);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export function readCsrfToken(request: FastifyRequest): string | undefined {
  const header = request.headers[CSRF_HEADER];
  if (typeof header === 'string' && header.length > 0) return header;

  const body: unknown = request.body;
  if (body !== null && typeof body === 'object' && CSRF_FIELD in body) {
    const value = (body as Record<string, unknown>)[CSRF_FIELD];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return undefined;
}

export interface CsrfGuardDeps {
  config: Config;
  /** Request-scoped renderer: a blocked form keeps the visitor's real identity. */
  renderPage: HtmlPageRenderer;
}

/**
 * One global guard instead of a check per route. Requests without a session
 * cookie keep their route's own 401/302 answer; only a present session is
 * checked, and only for state-changing methods.
 */
export function registerCsrfGuard(app: FastifyInstance, deps: CsrfGuardDeps): void {
  app.addHook('preHandler', async (request, reply) => {
    if (SAFE_METHODS.has(request.method)) return;

    const sessionToken = request.cookies[SESSION_COOKIE];
    if (!sessionToken) return;
    // preHandler runs after body parsing, so the `_csrf` form field is available.
    if (verifyCsrfToken(deps.config.sessionSecret, sessionToken, readCsrfToken(request))) {
      return;
    }

    if (request.url.startsWith('/api/')) {
      return reply.code(403).send({ error: 'csrf' });
    }
    return reply
      .code(403)
      .type('text/html')
      .header('cache-control', 'no-store')
      .send(
        deps.renderPage(request, reply, 'error', {
          title: 'Request blocked - Repoint',
          status: 403,
          heading: 'Request blocked',
          message: 'The form expired or came from another site. Reload the page and try again.',
        }),
      );
  });
}
