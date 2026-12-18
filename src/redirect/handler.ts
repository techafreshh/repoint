import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { isExpired } from '../links/expiry.js';
import { renderView } from '../views/render.js';

// The exact no-store set from the PRD: a browser must never reuse a target
// after a repoint.
const NO_CACHE_HEADERS = {
  'cache-control': 'no-store, no-cache, must-revalidate, max-age=0, private',
  pragma: 'no-cache',
  expires: '0',
} as const;

const slugParams = z.object({ slug: z.string() });

interface LinkLookupRow {
  deletedAt: string | null;
  expiresAt: string | null;
  targetUrl: string | null;
}

export function registerRedirectRoutes(app: FastifyInstance, deps: { db: Db }): void {
  // One indexed lookup per request; this module never touches dashboard or auth.
  // deleted_at is selected instead of filtered so a removed link can answer 410
  // while a slug that never existed still answers 404.
  const lookup = deps.db.prepare(
    `SELECT l.deleted_at AS deletedAt, l.expires_at AS expiresAt, t.target_url AS targetUrl
     FROM links l
     LEFT JOIN link_targets t ON t.id = l.active_target_id
     WHERE l.slug = ?`,
  );

  app.route({
    method: ['GET', 'HEAD'],
    url: '/:slug',
    handler: async (request, reply) => {
      const parsed = slugParams.safeParse(request.params);
      if (!parsed.success) {
        return reply.code(404).type('text/html').send(renderView('not-found', { title: 'Not found', slug: '' }));
      }

      const row = lookup.get(parsed.data.slug) as LinkLookupRow | undefined;
      if (!row) {
        return reply
          .code(404)
          .type('text/html')
          .send(renderView('not-found', { title: 'Not found', slug: parsed.data.slug }));
      }

      if (row.deletedAt !== null) {
        return reply
          .code(410)
          .headers(NO_CACHE_HEADERS)
          .type('text/html')
          .send(renderView('gone', { title: 'Link removed', slug: parsed.data.slug }));
      }

      // Expiry stops serving but never hides the link from its owner; a removed
      // link keeps explaining the permanent removal above.
      if (isExpired(row.expiresAt)) {
        return reply
          .code(410)
          .headers(NO_CACHE_HEADERS)
          .type('text/html')
          .send(renderView('expired', { title: 'Link expired', slug: parsed.data.slug }));
      }

      // A link without an active target is unreadable, not removed.
      if (row.targetUrl === null) {
        return reply
          .code(404)
          .type('text/html')
          .send(renderView('not-found', { title: 'Not found', slug: parsed.data.slug }));
      }

      return reply.code(302).headers(NO_CACHE_HEADERS).header('Location', row.targetUrl).send();
    },
  });
}
