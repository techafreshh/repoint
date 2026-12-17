import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { csrfTokenFor } from '../auth/csrf.js';
import {
  isSecureRequest,
  resolveSession,
  SESSION_COOKIE,
  setSessionCookie,
  type ResolvedSession,
} from '../auth/session.js';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { listLinks, type LinkSummary } from '../links/service.js';
import { renderDashboardPage, renderView } from '../views/render.js';
import { toLinksViewModel } from './links/view-model.js';

interface DashboardDeps {
  db: Db;
  config: Config;
}

function currentSession(request: FastifyRequest, reply: FastifyReply, deps: DashboardDeps): ResolvedSession | null {
  const session = resolveSession(deps.db, deps.config.sessionSecret, request.cookies[SESSION_COOKIE]);
  if (!session) return null;
  setSessionCookie(reply, session, isSecureRequest(request, deps.config.nodeEnv));
  return session;
}

/** The shell needs the same navigation/identity model on every page. */
function shellModel(session: ResolvedSession | null, deps: DashboardDeps, current: string) {
  return {
    signedIn: Boolean(session),
    user: session?.user ?? null,
    devAuth: deps.config.devAuth,
    current,
    csrfToken: session ? csrfTokenFor(deps.config.sessionSecret, session.token) : '',
  };
}

export function registerDashboardRoutes(app: FastifyInstance, deps: DashboardDeps): void {
  app.get('/', async (request, reply) => {
    return reply.type('text/html').send(
      renderView('home', {
        ...shellModel(currentSession(request, reply, deps), deps, 'home'),
        title: 'Repoint - one stable link, any target',
      }),
    );
  });

  app.get('/dashboard', async (request, reply) => {
    const session = currentSession(request, reply, deps);
    if (!session) return reply.code(302).header('location', '/login').send();
    const user = session.user;

    // A broken list query must not take the whole page down: the form still
    // works, so render the error state instead of a 500.
    let links: LinkSummary[] = [];
    let failed = false;
    try {
      links = listLinks(deps.db, user.id, deps.config.freeRepointLimit);
    } catch (error) {
      failed = true;
      request.log.error({ err: error }, 'failed to load dashboard links');
    }

    return reply.type('text/html').send(
      renderDashboardPage('links/page', {
        ...shellModel(session, deps, 'dashboard'),
        title: 'Dashboard - Repoint',
        view: toLinksViewModel(links, failed),
      }),
    );
  });

  app.get('/docs', async (request, reply) => {
    return reply.type('text/html').send(
      renderView('docs', {
        ...shellModel(currentSession(request, reply, deps), deps, 'docs'),
        title: 'Docs - Repoint',
      }),
    );
  });
}
