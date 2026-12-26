import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { resolveRequestSession } from '../auth/session.js';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { readSpaDocument, type SpaState } from './document.js';

export interface SpaDeps {
  db: Db;
  config: Config;
}

export interface SpaPageOptions {
  status?: number;
  state?: SpaState;
}

/**
 * One HTML answer for every SPA-owned route: the built document, never cached
 * (it is per-caller state once boot state is attached), with the status the
 * server decided.
 */
export function sendSpaPage(
  reply: FastifyReply,
  options: SpaPageOptions = {},
): FastifyReply {
  return reply
    .code(options.status ?? 200)
    .type('text/html')
    .header('cache-control', 'no-store')
    .send(readSpaDocument(options.state));
}

/** Every SPA-owned docs path. Exact routes keep an unknown docs path a real 404. */
const DOCS_PATHS = [
  '/docs',
  '/docs/analytics',
  '/docs/export',
  '/docs/privacy',
  '/docs/abuse',
  '/docs/design',
];

/**
 * Document routes for the SPA. Each keeps the server-side guard the EJS route
 * had, so access control never depends on client-side routing. Registered
 * before the /:slug redirect catch-all.
 */
export function registerSpaRoutes(app: FastifyInstance, deps: SpaDeps): void {
  app.get('/login', async (request: FastifyRequest, reply: FastifyReply) => {
    const session = resolveRequestSession(request, reply, deps);
    if (session) return reply.code(302).header('location', '/dashboard').send();
    return sendSpaPage(reply);
  });

  app.get('/', async (_request: FastifyRequest, reply: FastifyReply) => sendSpaPage(reply));

  for (const path of DOCS_PATHS) {
    app.get(path, async (_request: FastifyRequest, reply: FastifyReply) => sendSpaPage(reply));
  }

  app.get('/dashboard', async (request: FastifyRequest, reply: FastifyReply) => {
    const session = resolveRequestSession(request, reply, deps);
    if (!session) return reply.code(302).header('location', '/login').send();
    return sendSpaPage(reply);
  });

  // Owner access is enforced by the JSON API and by the page itself; the
  // document only needs a signed-in caller (a stranger gets the 403 view).
  app.get('/links/:slug', async (request: FastifyRequest, reply: FastifyReply) => {
    const session = resolveRequestSession(request, reply, deps);
    if (!session) return reply.code(302).header('location', '/login').send();
    return sendSpaPage(reply);
  });

  app.get('/account/sessions', async (request: FastifyRequest, reply: FastifyReply) => {
    const session = resolveRequestSession(request, reply, deps);
    if (!session) return reply.code(302).header('location', '/login').send();
    return sendSpaPage(reply);
  });
}
