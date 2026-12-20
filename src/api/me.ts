import type { FastifyInstance } from 'fastify';
import { csrfTokenFor } from '../auth/csrf.js';
import { isSecureRequest, resolveSession, SESSION_COOKIE, setSessionCookie } from '../auth/session.js';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';

/**
 * Bootstrap for the SPA: who is signed in (if anyone), the CSRF token every
 * mutation needs, and the flags that decide what the shell can offer. Always
 * 200 - the client chooses between the app and the signed-out views; the
 * server-side guards on the document routes stay authoritative for access.
 */
export function registerMeRoutes(app: FastifyInstance, deps: { db: Db; config: Config }): void {
  const oauthConfigured = deps.config.githubClientId !== '' && deps.config.githubClientSecret !== '';

  app.get('/api/me', async (request, reply) => {
    const session = resolveSession(deps.db, deps.config.sessionSecret, request.cookies[SESSION_COOKIE]);
    const flags = { devAuth: deps.config.devAuth, oauthConfigured };
    if (!session) {
      return reply.header('cache-control', 'no-store').send({ user: null, csrfToken: null, ...flags });
    }
    // Slid like every authed route: reading the shell is activity too.
    setSessionCookie(reply, session, isSecureRequest(request, deps.config.nodeEnv));
    return reply.header('cache-control', 'no-store').send({
      user: {
        id: session.user.id,
        login: session.user.login,
        name: session.user.name,
        avatarUrl: session.user.avatarUrl,
      },
      csrfToken: csrfTokenFor(deps.config.sessionSecret, session.token),
      ...flags,
    });
  });
}
