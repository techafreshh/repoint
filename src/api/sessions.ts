import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  clearSessionCookie,
  listSessions,
  resolveRequestSession,
  resolveSession,
  revokeOtherSessions,
  revokeSession,
  SESSION_COOKIE,
  type ResolvedSession,
} from '../auth/session.js';
import { sendRateLimited, type RateLimits } from '../security/rate-limit.js';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';

const sessionParams = z.object({ id: z.string().regex(/^[0-9a-f]{64}$/) });

export interface SessionApiDeps {
  db: Db;
  config: Config;
  limits: RateLimits;
}

function sendError(reply: FastifyReply, status: number, error: string): FastifyReply {
  return reply.code(status).header('cache-control', 'no-store').send({ error });
}

export function registerSessionApiRoutes(app: FastifyInstance, deps: SessionApiDeps): void {
  // The guard resolves the session to pick the bucket; the handler needs the
  // same session, and resolveSession also slides the expiry, so it runs once.
  const resolvedSessions = new WeakMap<FastifyRequest, ResolvedSession | null>();

  /**
   * Counts one mutation in onRequest, before the CSRF preHandler can reject it,
   * so every request to the route spends budget. Signed-in callers are keyed by
   * account so one noisy address cannot lock out another account, anonymous
   * ones by daily-salted address. The JSON 429 is the same shape the other
   * /api routes send.
   */
  const rateLimitSessionMutation = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> => {
    const session = resolveSession(
      deps.db,
      deps.config.sessionSecret,
      request.cookies[SESSION_COOKIE],
    );
    resolvedSessions.set(request, session);
    const limit = session
      ? deps.limits.sessionMutationByAccount(session.user.id)
      : deps.limits.sessionMutationByAddress(request.ip);
    if (!limit.allowed) sendRateLimited(reply, limit);
  };

  app.get('/api/account/sessions', async (request, reply) => {
    const session = resolveRequestSession(request, reply, deps);
    if (!session) return sendError(reply, 401, 'unauthorized');
    const items = listSessions(deps.db, session.user.id, session.id);
    return reply.header('cache-control', 'no-store').send({
      items,
      count: items.length,
      otherCount: items.filter((item) => !item.current).length,
    });
  });

  // Registered before the :id route so the literal segment is unambiguous.
  app.post('/api/account/sessions/revoke-others', { onRequest: rateLimitSessionMutation }, async (request, reply) => {
    // No cookie slide on a mutation: the next GET refreshes it.
    const session = resolvedSessions.get(request);
    if (!session) return sendError(reply, 401, 'unauthorized');

    return reply
      .header('cache-control', 'no-store')
      .send({ revoked: revokeOtherSessions(deps.db, session.user.id, session.id) });
  });

  app.post('/api/account/sessions/:id/revoke', { onRequest: rateLimitSessionMutation }, async (request, reply) => {
    const session = resolvedSessions.get(request);
    if (!session) return sendError(reply, 401, 'unauthorized');

    const params = sessionParams.safeParse(request.params);
    if (!params.success) return sendError(reply, 404, 'not_found');

    const current = params.data.id === session.id;
    if (!revokeSession(deps.db, session.user.id, params.data.id)) {
      return sendError(reply, 404, 'not_found');
    }
    // Revoking the presented session signs this browser out too.
    if (current) clearSessionCookie(reply);
    return reply.header('cache-control', 'no-store').send({ revoked: true, current });
  });
}
