import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { renderQrPng, renderQrSvg } from '../links/qr.js';
import { resolveOwnedLink } from './owned-link.js';

interface QrFormat {
  contentType: string;
  extension: 'svg' | 'png';
  render: (text: string) => Promise<string | Buffer>;
}

const FORMATS = {
  svg: { contentType: 'image/svg+xml', extension: 'svg', render: renderQrSvg },
  png: { contentType: 'image/png', extension: 'png', render: renderQrPng },
} satisfies Record<string, QrFormat>;

type QrFormatName = keyof typeof FORMATS;

/** Owner-only QR downloads for the link's stable short URL. */
export function registerQrRoutes(app: FastifyInstance, deps: { db: Db; config: Config }): void {
  const handler = (format: QrFormatName) => async (request: FastifyRequest, reply: FastifyReply) => {
    const link = resolveOwnedLink(request, reply, deps);
    if (!link) return reply;

    const spec = FORMATS[format];
    // Encode the stored slug, never the raw path parameter: the symbol must
    // point at the URL the redirect actually serves.
    const body = await spec.render(`${deps.config.baseUrl}/${link.slug}`);
    return reply
      .type(spec.contentType)
      .header('content-disposition', `attachment; filename="${link.slug}-qr.${spec.extension}"`)
      .header('cache-control', 'private, no-store')
      .send(body);
  };

  app.get('/api/links/:slug/qr.svg', handler('svg'));
  app.get('/api/links/:slug/qr.png', handler('png'));
}
