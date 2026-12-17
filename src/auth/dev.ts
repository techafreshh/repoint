import type { FastifyInstance } from 'fastify';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { createSession, setSessionCookie } from './session.js';

export const DEV_GITHUB_ID = 'dev-local';
export const DEV_LOGIN = 'dev';

function upsertDevUser(db: Db): number {
  const row = db
    .prepare(
      `INSERT INTO users (github_id, login, name)
       VALUES (?, ?, ?)
       ON CONFLICT(github_id) DO UPDATE SET login = excluded.login
       RETURNING id`,
    )
    .get(DEV_GITHUB_ID, DEV_LOGIN, 'Dev user') as { id: number };
  return row.id;
}

export function registerDevAuthRoutes(app: FastifyInstance, deps: { db: Db; config: Config }): void {
  app.get('/dev-login', async (request, reply) => {
    if (!deps.config.devAuth) {
      return reply.code(404).send({ error: 'not_found', message: 'Dev auth is disabled.' });
    }
    const userId = upsertDevUser(deps.db);
    const session = createSession(deps.db, userId, deps.config.sessionSecret);
    // Secure is set only on HTTPS so a local HTTP probe can send the cookie back.
    setSessionCookie(reply, session, request.protocol === 'https');
    return reply.code(302).header('location', '/dashboard').send();
  });
}
