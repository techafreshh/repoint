import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isSecureRequest, resolveSession, SESSION_COOKIE, setSessionCookie, type SessionUser } from '../auth/session.js';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { listLinks } from '../links/service.js';
import { renderView } from '../views/render.js';

interface DashboardDeps {
  db: Db;
  config: Config;
}

function currentUser(request: FastifyRequest, reply: FastifyReply, deps: DashboardDeps): SessionUser | null {
  const session = resolveSession(deps.db, deps.config.sessionSecret, request.cookies[SESSION_COOKIE]);
  if (!session) return null;
  setSessionCookie(reply, session, isSecureRequest(request, deps.config.nodeEnv));
  return session.user;
}

/** The shell needs the same navigation/identity model on every page. */
function shellModel(user: SessionUser | null, deps: DashboardDeps, current: string) {
  return {
    signedIn: Boolean(user),
    user,
    devAuth: deps.config.devAuth,
    current,
  };
}

export function registerDashboardRoutes(app: FastifyInstance, deps: DashboardDeps): void {
  app.get('/', async (request, reply) => {
    return reply.type('text/html').send(
      renderView('home', {
        ...shellModel(currentUser(request, reply, deps), deps, 'home'),
        title: 'Repoint - one stable link, any target',
      }),
    );
  });

  app.get('/dashboard', async (request, reply) => {
    const user = currentUser(request, reply, deps);
    if (!user) return reply.code(302).header('location', '/').send();

    const links = listLinks(deps.db, user.id, deps.config.freeRepointLimit).map((link) => ({
      ...link,
      shortUrl: `${deps.config.baseUrl}/${link.slug}`,
      createdDate: new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' }).format(
        new Date(link.createdAt),
      ),
    }));
    return reply.type('text/html').send(
      renderView('dashboard', {
        ...shellModel(user, deps, 'dashboard'),
        title: 'Dashboard - Repoint',
        links,
      }),
    );
  });

  app.get('/docs', async (request, reply) => {
    return reply.type('text/html').send(
      renderView('docs', {
        ...shellModel(currentUser(request, reply, deps), deps, 'docs'),
        title: 'Docs - Repoint',
      }),
    );
  });
}
