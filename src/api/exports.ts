import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { resolveRequestSession } from '../auth/session.js';
import type { Config } from '../config.js';
import { listTargetMarkers } from '../dashboard/analytics/queries.js';
import { parseHitTableFilters } from '../dashboard/hits/filters.js';
import type { Db } from '../db/client.js';
import { hitExtent, loadRawHits, type RawHit } from '../hits/raw.js';
import { findLinkTargetState } from '../links/targets.js';

/** PRD raw-hit order; the CSV header and the JSON key order both follow it. */
export const EXPORT_FIELDS = [
  'ts',
  'method',
  'path',
  'status',
  'ua',
  'referer',
  'device',
  'bot',
  'target_version',
  'visitor_hash',
  'duplicate',
] as const;

export type ExportField = (typeof EXPORT_FIELDS)[number];

export interface ExportHit {
  ts: string;
  method: string;
  path: string;
  status: number | null;
  ua: string | null;
  referer: string | null;
  device: string | null;
  bot: string | null;
  target_version: number;
  visitor_hash: string | null;
  duplicate: boolean;
}

export type ExportFormat = 'csv' | 'json';

const exportParams = z.object({ slug: z.string().min(1) });

const CONTENT_TYPES: Record<ExportFormat, string> = {
  csv: 'text/csv; charset=utf-8',
  json: 'application/json; charset=utf-8',
};

export function toExportHit(hit: RawHit): ExportHit {
  return {
    ts: hit.ts,
    method: hit.method,
    path: hit.path,
    status: hit.status,
    ua: hit.userAgent,
    referer: hit.referer,
    device: hit.deviceClass,
    bot: hit.botName,
    target_version: hit.targetVersion,
    visitor_hash: hit.visitorHash,
    duplicate: hit.isDuplicate,
  };
}

/**
 * RFC 4180 field: quote when the value contains a delimiter, quote, CR or LF,
 * and double embedded quotes. Null is an empty field, never the text "null".
 */
export function csvField(value: string | number | boolean | null): string {
  if (value === null) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Header, one line per hit in EXPORT_FIELDS order, trailing newline. */
export function toCsv(hits: ExportHit[]): string {
  const lines = [EXPORT_FIELDS.join(',')];
  for (const hit of hits) {
    lines.push(EXPORT_FIELDS.map((field) => csvField(hit[field])).join(','));
  }
  return `${lines.join('\n')}\n`;
}

export function toJson(hits: ExportHit[]): string {
  return JSON.stringify(hits);
}

function sendExportError(reply: FastifyReply, status: number, body: Record<string, unknown>): FastifyReply {
  return reply.code(status).header('cache-control', 'no-store').send(body);
}

/**
 * Owner-only evidence exports. Auth precedence matches the link API routes:
 * session (401) -> slug (404) -> ownership (403) -> filters (400).
 */
export function registerExportRoutes(app: FastifyInstance, deps: { db: Db; config: Config }): void {
  const handler = (format: ExportFormat) => (request: FastifyRequest, reply: FastifyReply) => {
    const session = resolveRequestSession(request, reply, deps);
    if (!session) return sendExportError(reply, 401, { error: 'unauthorized' });

    const params = exportParams.safeParse(request.params);
    if (!params.success) return sendExportError(reply, 404, { error: 'not_found' });

    const link = findLinkTargetState(deps.db, params.data.slug);
    if (!link) return sendExportError(reply, 404, { error: 'not_found' });
    if (link.userId !== session.user.id) return sendExportError(reply, 403, { error: 'forbidden' });

    const extent = hitExtent(deps.db, link.linkId);
    const versions = listTargetMarkers(deps.db, link.linkId).map((marker) => marker.version);
    // No chart buckets here, so the 366-day readability cap does not apply: a
    // default export is the whole log, however old the first hit is.
    const parsed = parseHitTableFilters(request.query, {
      extent,
      versions,
      maxRangeDays: Number.POSITIVE_INFINITY,
    });
    if (!parsed.ok) {
      return sendExportError(reply, 400, {
        error: 'invalid_filters',
        field: parsed.error.field,
        message: parsed.error.message,
      });
    }

    const filters = parsed.filters;
    const hits = loadRawHits(deps.db, {
      linkId: link.linkId,
      from: filters.from,
      to: filters.to,
      version: filters.version,
      kind: filters.kind,
    }).map(toExportHit);

    const filename = `repoint-${link.slug.replace(/[^a-z0-9-]/gi, '_')}-hits.${format}`;
    return reply
      .type(CONTENT_TYPES[format])
      .header('content-disposition', `attachment; filename="${filename}"`)
      .header('cache-control', 'no-store')
      .send(format === 'csv' ? toCsv(hits) : toJson(hits));
  };

  app.get('/api/links/:slug/hits.csv', handler('csv'));
  app.get('/api/links/:slug/hits.json', handler('json'));
}
