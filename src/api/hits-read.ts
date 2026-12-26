import type { FastifyInstance } from 'fastify';
import { analyticsExtent, linkHasHits } from '../hits/analytics.js';
import { hasQueryValue, parseHitTableFilters, type AnalyticsFilters } from '../hits/filters.js';
import { hitBotLabel } from '../hits/metrics.js';
import { countRawHits, loadRawHits, RAW_HIT_ROW_LIMIT } from '../hits/raw.js';
import { listTargetMarkers } from '../links/targets.js';
import { filtersJson } from './analytics-read.js';
import { resolveOwnedLink } from './owned-link.js';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';

export interface RawHitJson {
  ts: string;
  method: string;
  path: string;
  status: number | null;
  device: string | null;
  bot: string | null;
  version: number;
  duplicate: boolean;
  visitorHash: string | null;
}

/**
 * The export reuses the filters the owner actually set. Default bounds are
 * omitted on purpose: the export endpoint then spans the whole log, while the
 * table keeps its chart-sized window.
 */
function exportHref(
  slug: string,
  format: 'csv' | 'json',
  filters: AnalyticsFilters,
  query: unknown,
): string {
  const params = new URLSearchParams({ kind: filters.kind });
  if (hasQueryValue(query, ['from', 'start'])) params.set('from', filters.from);
  if (hasQueryValue(query, ['to', 'end'])) params.set('to', filters.to);
  if (filters.version !== null) params.set('version', String(filters.version));
  return `/api/links/${encodeURIComponent(slug)}/hits.${format}?${params.toString()}`;
}

export function registerHitsReadRoutes(app: FastifyInstance, deps: { db: Db; config: Config }): void {
  app.get('/api/links/:slug/hits', async (request, reply) => {
    const link = resolveOwnedLink(request, reply, deps);
    if (!link) return reply;

    const extent = analyticsExtent(deps.db, link.linkId);
    const versions = listTargetMarkers(deps.db, link.linkId).map((marker) => marker.version);
    const parsed = parseHitTableFilters(request.query, { extent, versions });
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
    const query = {
      linkId: link.linkId,
      from: filters.from,
      to: filters.to,
      version: filters.version,
      kind: filters.kind,
    };
    const rows = loadRawHits(deps.db, query, RAW_HIT_ROW_LIMIT);
    const total = countRawHits(deps.db, query);

    return reply.header('cache-control', 'no-store').send({
      filters: filtersJson(filters),
      extent,
      versions,
      rows: rows.map(
        (hit): RawHitJson => ({
          ts: hit.ts,
          method: hit.method,
          path: hit.path,
          status: hit.status,
          device: hit.deviceClass,
          bot: hitBotLabel(hit.deviceClass, hit.botName),
          version: hit.targetVersion,
          duplicate: hit.isDuplicate,
          visitorHash: hit.visitorHash,
        }),
      ),
      total,
      shown: rows.length,
      truncated: total > rows.length,
      rowLimit: RAW_HIT_ROW_LIMIT,
      hasHits: linkHasHits(deps.db, link.linkId),
      filteredEmpty: total === 0 && linkHasHits(deps.db, link.linkId),
      exports: {
        csv: exportHref(link.slug, 'csv', filters, request.query),
        json: exportHref(link.slug, 'json', filters, request.query),
      },
    });
  });
}
