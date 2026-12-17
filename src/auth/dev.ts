import type { FastifyInstance } from 'fastify';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { createSession, isSecureRequest, setSessionCookie } from './session.js';
import { upsertUser } from './users.js';

export const DEV_GITHUB_ID = 'dev-local';
export const DEV_LOGIN = 'dev';

export function registerDevAuthRoutes(app: FastifyInstance, deps: { db: Db; config: Config }): void {
  app.get('/dev-login', async (request, reply) => {
    if (!deps.config.devAuth) {
      return reply.code(404).send({ error: 'not_found', message: 'Dev auth is disabled.' });
    }
    const userId = upsertUser(deps.db, {
      githubId: DEV_GITHUB_ID,
      login: DEV_LOGIN,
      name: 'Dev user',
      avatarUrl: null,
    });
    const session = createSession(deps.db, userId, deps.config.sessionSecret);
    setSessionCookie(reply, session, isSecureRequest(request, deps.config.nodeEnv));
    return reply.code(302).header('location', '/dashboard').send();
  });
}
