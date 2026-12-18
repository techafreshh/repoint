import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { resolveRequestSession, type ResolvedSession } from '../auth/session.js';
import { loadLinkDetail } from '../links/detail.js';
import { listLinks, type LinkSummary } from '../links/service.js';
import { renderDashboardPage, renderView } from '../views/render.js';
import { loadAnalyticsSection } from './analytics/section.js';
import { loadHitTableSection } from './hits/table.js';
import { toLinkDetailViewModel, toLinksViewModel } from './links/view-model.js';
import { shellModel, type ShellDeps } from './shell.js';

const linkParams = z.object({ slug: z.string().min(1) });

/** Renders the shared shell around a 403/404 body; the detail page never leaks data through it. */
function sendDashboardError(
  reply: FastifyReply,
  deps: ShellDeps,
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

export function registerDashboardRoutes(app: FastifyInstance, deps: ShellDeps): void {
  app.get('/', async (request, reply) => {
    return reply.type('text/html').send(
      renderView('home', {
        ...shellModel(resolveRequestSession(request, reply, deps), deps, 'home'),
        title: 'Repoint - one stable link, any target',
      }),
    );
  });

  app.get('/dashboard', async (request, reply) => {
    const session = resolveRequestSession(request, reply, deps);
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
    const session = resolveRequestSession(request, reply, deps);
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
        hits: loadHitTableSection({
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
        ...shellModel(resolveRequestSession(request, reply, deps), deps, 'docs'),
        title: 'Docs - Repoint',
      }),
    );
  });
}
