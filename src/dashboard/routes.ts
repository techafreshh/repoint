import type { FastifyInstance, FastifyRequest } from 'fastify';
import { findSessionUser, SESSION_COOKIE, type SessionUser } from '../auth/session.js';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { listLinks } from '../links/service.js';
import { renderView } from '../views/render.js';

function currentUser(request: FastifyRequest, deps: { db: Db; config: Config }): SessionUser | null {
  return findSessionUser(deps.db, deps.config.sessionSecret, request.cookies[SESSION_COOKIE]);
}

export function registerDashboardRoutes(app: FastifyInstance, deps: { db: Db; config: Config }): void {
  app.get('/', async (request, reply) => {
    const user = currentUser(request, deps);
    return reply.type('text/html').send(
      renderView('home', {
        title: 'Repoint - one stable link, any target',
        signedIn: Boolean(user),
        user,
        devAuth: deps.config.devAuth,
        current: 'home',
      }),
    );
  });

  app.get('/dashboard', async (request, reply) => {
    const user = currentUser(request, deps);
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
        title: 'Dashboard - Repoint',
        signedIn: true,
        user,
        links,
        devAuth: deps.config.devAuth,
        current: 'dashboard',
      }),
    );
  });
}
