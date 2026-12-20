import type { FastifyInstance } from 'fastify';
import { analyticsExtent, linkHasHits, loadAnalytics } from '../hits/analytics.js';
import { parseAnalyticsFilters, type AnalyticsFilters } from '../hits/filters.js';
import { listTargetMarkers } from '../links/targets.js';
import { resolveOwnedLink } from './owned-link.js';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';

export const ANALYTICS_CAVEAT =
  'A click proves an HTTP request reached the redirect - not that the video was watched.';

export interface AnalyticsFiltersJson {
  from: string;
  to: string;
  kind: AnalyticsFilters['kind'];
  version: number | null;
  active: boolean;
}

export function filtersJson(filters: AnalyticsFilters): AnalyticsFiltersJson {
  return {
    from: filters.from,
    to: filters.to,
    kind: filters.kind,
    version: filters.version,
    active: filters.active,
  };
}

/**
 * The chart's data, not its drawing: the SPA owns the SVG. Every number comes
 * from the same buckets, so the summary and the chart cannot disagree.
 */
export function registerAnalyticsReadRoutes(
  app: FastifyInstance,
  deps: { db: Db; config: Config },
): void {
  app.get('/api/links/:slug/analytics', async (request, reply) => {
    const link = resolveOwnedLink(request, reply, deps);
    if (!link) return reply;

    const extent = analyticsExtent(deps.db, link.linkId);
    const versions = listTargetMarkers(deps.db, link.linkId).map((marker) => marker.version);
    const parsed = parseAnalyticsFilters(request.query, { extent, versions });
    if (!parsed.ok) {
      return reply.code(400).header('cache-control', 'no-store').send({
        error: 'invalid_filters',
        field: parsed.error.field,
        message: parsed.error.message,
        extent,
        versions,
      });
    }

    const filters = parsed.filters;
    const data = loadAnalytics(deps.db, { linkId: link.linkId, filters });
    const hasHits = linkHasHits(deps.db, link.linkId);
    const total = data.totals.human + data.totals.bot + data.totals.duplicate;

    return reply.header('cache-control', 'no-store').send({
      filters: filtersJson(filters),
      extent,
      versions,
      summary: data.totals,
      unit: data.unit,
      // Only the untouched default window is described as capped; an explicit
      // range - even one re-submitted unchanged - is judged on its own.
      rangeCapped: extent.capped && filters.from === extent.from && filters.to === extent.to,
      filteredEmpty: total === 0 && hasHits,
      hasHits,
      buckets: data.buckets,
      markers: data.markers.map((marker) => ({
        version: marker.version,
        targetUrl: marker.targetUrl,
        createdAt: marker.createdAt,
        selected: marker.version === filters.version,
      })),
      caveat: ANALYTICS_CAVEAT,
    });
  });
}
