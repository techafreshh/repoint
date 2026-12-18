import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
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
import { loadLinkDetail } from '../links/detail.js';
import { listLinks, type LinkSummary } from '../links/service.js';
import { renderDashboardPage, renderView } from '../views/render.js';
import { loadAnalyticsSection } from './analytics/section.js';
import { toLinkDetailViewModel, toLinksViewModel } from './links/view-model.js';

interface DashboardDeps {
  db: Db;
  config: Config;
}

const linkParams = z.object({ slug: z.string().min(1) });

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

/** Renders the shared shell around a 403/404 body; the detail page never leaks data through it. */
function sendDashboardError(
  reply: FastifyReply,
  deps: DashboardDeps,
  session: ResolvedSession,
  status: 403 | 404,
  heading: string,
  message: string,
) {
  return reply
    .code(status)
    .type('text/html')
    .send(
      renderView('error', {
        ...shellModel(session, deps, 'dashboard'),
        title: `${heading} - Repoint`,
        status,
        heading,
        message,
      }),
    );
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

  app.get('/links/:slug', async (request, reply) => {
    const session = currentSession(request, reply, deps);
    if (!session) return reply.code(302).header('location', '/login').send();

    const params = linkParams.safeParse(request.params);
    if (!params.success) {
      return sendDashboardError(reply, deps, session, 404, 'Link not found', 'That link does not exist.');
    }
    const outcome = loadLinkDetail(deps.db, params.data.slug, session.user.id);
    if (outcome.status === 'not_found') {
      return sendDashboardError(reply, deps, session, 404, 'Link not found', 'That link does not exist.');
    }
    if (outcome.status === 'forbidden') {
      return sendDashboardError(
        reply,
        deps,
        session,
        403,
        'Not your link',
        'You can only open links you own.',
      );
    }

    return reply.type('text/html').send(
      renderDashboardPage('links/detail', {
        ...shellModel(session, deps, 'dashboard'),
        title: `${outcome.detail.slug} - Repoint`,
        view: toLinkDetailViewModel(outcome.detail, {
          baseUrl: deps.config.baseUrl,
          repointLimit: deps.config.freeRepointLimit,
        }),
        analytics: loadAnalyticsSection({
          db: deps.db,
          linkId: outcome.detail.linkId,
          slug: outcome.detail.slug,
          query: request.query,
          logger: request.log,
        }),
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
