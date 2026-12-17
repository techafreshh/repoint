import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { renderView } from '../views/render.js';

// The exact no-store set from the PRD: a browser must never reuse a target
// after a repoint.
const NO_CACHE_HEADERS = {
  'cache-control': 'no-store, no-cache, must-revalidate, max-age=0, private',
  pragma: 'no-cache',
  expires: '0',
} as const;

const slugParams = z.object({ slug: z.string() });

interface ActiveTargetRow {
  targetUrl: string;
}

export function registerRedirectRoutes(app: FastifyInstance, deps: { db: Db }): void {
  // One indexed lookup per request; this module never touches dashboard or auth.
  const lookup = deps.db.prepare(
    `SELECT t.target_url AS targetUrl
     FROM links l
     JOIN link_targets t ON t.id = l.active_target_id
     WHERE l.slug = ? AND l.deleted_at IS NULL`,
  );

  app.route({
    method: ['GET', 'HEAD'],
    url: '/:slug',
    handler: async (request, reply) => {
      const parsed = slugParams.safeParse(request.params);
      if (!parsed.success) {
        return reply.code(404).type('text/html').send(renderView('not-found', { title: 'Not found', slug: '' }));
      }

      const row = lookup.get(parsed.data.slug) as ActiveTargetRow | undefined;
      if (!row) {
        return reply
          .code(404)
          .type('text/html')
          .send(renderView('not-found', { title: 'Not found', slug: parsed.data.slug }));
      }

      return reply.code(302).headers(NO_CACHE_HEADERS).header('Location', row.targetUrl).send();
    },
  });
}
