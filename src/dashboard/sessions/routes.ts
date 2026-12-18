import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import {
  clearSessionCookie,
  listSessions,
  resolveRequestSession,
  resolveSession,
  revokeOtherSessions,
  revokeSession,
  SESSION_COOKIE,
} from '../../auth/session.js';
import { renderDashboardPage } from '../../views/render.js';
import { shellModel, type ShellDeps } from '../shell.js';
import { toSessionsViewModel, type SessionsNotice } from './view-model.js';

const noticeQuery = z.object({
  notice: z.enum(['revoked', 'others', 'missing']).optional(),
});

const sessionParams = z.object({ id: z.string().regex(/^[0-9a-f]{64}$/) });

/** Every answer here is per-caller state: never let a proxy or browser cache it. */
function redirect(reply: FastifyReply, location: string): FastifyReply {
  return reply.code(302).header('cache-control', 'no-store').header('location', location).send();
}

export function registerSessionRoutes(app: FastifyInstance, deps: ShellDeps): void {
  app.get('/account/sessions', async (request, reply) => {
    const session = resolveRequestSession(request, reply, deps);
    if (!session) return redirect(reply, '/login');

    const parsed = noticeQuery.safeParse(request.query);
    const notice: SessionsNotice | undefined = parsed.success ? parsed.data.notice : undefined;
    const sessions = listSessions(deps.db, session.user.id, session.id);
    return reply
      .type('text/html')
      .header('cache-control', 'no-store')
      .send(
        renderDashboardPage('sessions/page', {
          ...shellModel(session, deps, 'sessions'),
          title: 'Sessions - Repoint',
          view: toSessionsViewModel(sessions, notice),
        }),
      );
  });

  // Registered before the :id route so the literal segment is unambiguous.
  app.post('/account/sessions/revoke-others', async (request, reply) => {
    // No cookie slide on a mutation: the redirect's GET refreshes it.
    const session = resolveSession(
      deps.db,
      deps.config.sessionSecret,
      request.cookies[SESSION_COOKIE],
    );
    if (!session) return redirect(reply, '/login');

    const revoked = revokeOtherSessions(deps.db, session.user.id, session.id);
    return redirect(
      reply,
      revoked > 0 ? '/account/sessions?notice=others' : '/account/sessions',
    );
  });

  app.post('/account/sessions/:id/revoke', async (request, reply) => {
    const session = resolveSession(
      deps.db,
      deps.config.sessionSecret,
      request.cookies[SESSION_COOKIE],
    );
    if (!session) return redirect(reply, '/login');

    const params = sessionParams.safeParse(request.params);
    if (!params.success) return redirect(reply, '/account/sessions?notice=missing');

    const revoked = revokeSession(deps.db, session.user.id, params.data.id);
    if (!revoked) return redirect(reply, '/account/sessions?notice=missing');
    if (params.data.id === session.id) {
      clearSessionCookie(reply);
      return redirect(reply, '/');
    }
    return redirect(reply, '/account/sessions?notice=revoked');
  });
}
