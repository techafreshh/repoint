import type { FastifyInstance } from 'fastify';
import { csrfTokenFor } from '../auth/csrf.js';
import { isSecureRequest, resolveSession, SESSION_COOKIE, setSessionCookie } from '../auth/session.js';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';

/**
 * JSON clients (the dashboard fetch) read the token here instead of scraping
 * it from a form. The session is resolved and slid like every authed route.
 */
export function registerCsrfApiRoutes(app: FastifyInstance, deps: { db: Db; config: Config }): void {
  app.get('/api/csrf', async (request, reply) => {
    const session = resolveSession(deps.db, deps.config.sessionSecret, request.cookies[SESSION_COOKIE]);
    if (!session) {
      return reply.code(401).send({ error: 'unauthorized', message: 'Sign in before requesting a CSRF token.' });
    }
    setSessionCookie(reply, session, isSecureRequest(request, deps.config.nodeEnv));
    return reply
      .header('cache-control', 'no-store')
      .send({ csrfToken: csrfTokenFor(deps.config.sessionSecret, session.token) });
  });
}
