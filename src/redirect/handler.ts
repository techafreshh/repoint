import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { createDedupe } from '../hits/dedupe.js';
import { createHitLogger } from '../hits/logger.js';
import { createHitWriter, type HitWriter } from '../hits/writer.js';
import { isExpired } from '../links/expiry.js';
import { renderView, type HtmlPageRenderer } from '../views/render.js';

// The exact no-store set from the PRD: a browser must never reuse a target
// after a repoint.
const NO_CACHE_HEADERS = {
  'cache-control': 'no-store, no-cache, must-revalidate, max-age=0, private',
  pragma: 'no-cache',
  expires: '0',
} as const;

const slugParams = z.object({ slug: z.string() });

interface LinkLookupRow {
  linkId: number;
  slug: string;
  deletedAt: string | null;
  expiresAt: string | null;
  targetId: number | null;
  targetVersion: number | null;
  targetUrl: string | null;
}

export interface RedirectDeps {
  db: Db;
  config: Config;
  /**
   * Renders the 404 page with the caller's session. Injected by the
   * composition root so this module stays independent of dashboard and auth.
   */
  renderPage: HtmlPageRenderer;
  /** Test seam for the raw hit insert; production omits it. */
  hitWriter?: HitWriter;
}

export function registerRedirectRoutes(app: FastifyInstance, deps: RedirectDeps): void {
  // One indexed lookup per request; this module never touches dashboard or auth.
  // deleted_at is selected instead of filtered so a removed link can answer 410
  // while a slug that never existed still answers 404. NOCASE matches the
  // unique index, keeping a mixed-case row reachable at its lowercase URL.
  const lookup = deps.db.prepare(
    `SELECT l.id AS linkId, l.slug, l.deleted_at AS deletedAt, l.expires_at AS expiresAt,
            t.id AS targetId, t.version AS targetVersion, t.target_url AS targetUrl
     FROM links l
     LEFT JOIN link_targets t ON t.id = l.active_target_id
     WHERE l.slug = ? COLLATE NOCASE`,
  );

  // LOADTEST_SKIP_HITS exists to measure the redirect without analytics cost,
  // so no recorder is composed at all: dedupe and the visitor HMAC are skipped
  // too, not just the insert.
  const recordHit = deps.config.loadtestSkipHits
    ? null
    : createHitLogger({
        writer: deps.hitWriter ?? createHitWriter(deps.db),
        dedupe: createDedupe(deps.db),
        ipHashSecret: deps.config.ipHashSecret,
      });

  // The 404 body varies by session cookie and carries a CSRF token, so it must
  // never be stored by a shared cache.
  function sendNotFound(request: FastifyRequest, reply: FastifyReply, slug: string) {
    return reply
      .code(404)
      .type('text/html')
      .header('cache-control', 'no-store')
      .send(deps.renderPage(request, reply, 'not-found', { title: 'Not found', slug }));
  }

  // The response is already sent when this runs: a failed analytics write is
  // logged (without request headers, address or cookie) and never changes the
  // redirect. A known slug without an active target has no target_id to log.
  function recordHitSafely(request: FastifyRequest, row: LinkLookupRow, status: number): void {
    if (recordHit === null || row.targetId === null || row.targetVersion === null) return;
    try {
      recordHit(
        request,
        { id: row.linkId, slug: row.slug },
        { id: row.targetId, version: row.targetVersion },
        status,
      );
    } catch (error) {
      request.log.error({ err: error }, 'hit logging failed');
    }
  }

  app.route({
    method: ['GET', 'HEAD'],
    url: '/:slug',
    handler: async (request, reply) => {
      const parsed = slugParams.safeParse(request.params);
      if (!parsed.success) {
        return sendNotFound(request, reply, '');
      }

      const row = lookup.get(parsed.data.slug) as LinkLookupRow | undefined;
      if (!row) {
        return sendNotFound(request, reply, parsed.data.slug);
      }

      if (row.deletedAt !== null) {
        const response = reply
          .code(410)
          .headers(NO_CACHE_HEADERS)
          .type('text/html')
          .send(renderView('gone', { title: 'Link removed', slug: parsed.data.slug }));
        recordHitSafely(request, row, 410);
        return response;
      }

      // Expiry stops serving but never hides the link from its owner; a removed
      // link keeps explaining the permanent removal above.
      if (isExpired(row.expiresAt)) {
        const response = reply
          .code(410)
          .headers(NO_CACHE_HEADERS)
          .type('text/html')
          .send(renderView('expired', { title: 'Link expired', slug: parsed.data.slug }));
        recordHitSafely(request, row, 410);
        return response;
      }

      // A link without an active target is unreadable, not removed.
      if (row.targetUrl === null) {
        return sendNotFound(request, reply, parsed.data.slug);
      }

      const response = reply
        .code(302)
        .headers(NO_CACHE_HEADERS)
        .header('Location', row.targetUrl)
        .send();
      recordHitSafely(request, row, 302);
      return response;
    },
  });
}
