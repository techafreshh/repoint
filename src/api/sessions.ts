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

/**
 * Counts one mutation; returns the 429 reply when the caller is over budget.
 * Signed-in callers are keyed by account so one noisy address cannot lock out
 * another account, anonymous ones by daily-salted address. The JSON 429 is the
 * same shape the other /api routes send.
 */
function limitMutation(
  request: FastifyRequest,
  reply: FastifyReply,
  deps: SessionApiDeps,
  session: ResolvedSession | null,
): FastifyReply | null {
  const limit = session
    ? deps.limits.sessionMutationByAccount(session.user.id)
    : deps.limits.sessionMutationByAddress(request.ip);
  return limit.allowed ? null : sendRateLimited(reply, limit);
}

export function registerSessionApiRoutes(app: FastifyInstance, deps: SessionApiDeps): void {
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
  app.post('/api/account/sessions/revoke-others', async (request, reply) => {
    // No cookie slide on a mutation: the next GET refreshes it.
    const session = resolveSession(deps.db, deps.config.sessionSecret, request.cookies[SESSION_COOKIE]);
    const limited = limitMutation(request, reply, deps, session);
    if (limited) return limited;
    if (!session) return sendError(reply, 401, 'unauthorized');

    return reply
      .header('cache-control', 'no-store')
      .send({ revoked: revokeOtherSessions(deps.db, session.user.id, session.id) });
  });

  app.post('/api/account/sessions/:id/revoke', async (request, reply) => {
    const session = resolveSession(deps.db, deps.config.sessionSecret, request.cookies[SESSION_COOKIE]);
    const limited = limitMutation(request, reply, deps, session);
    if (limited) return limited;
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
