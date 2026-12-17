import { fileURLToPath } from 'node:url';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { registerDevAuthRoutes } from './auth/dev.js';
import type { Config } from './config.js';
import { registerDashboardRoutes } from './dashboard/routes.js';
import type { Db } from './db/client.js';
import { registerHealthRoutes } from './health/routes.js';
import { registerLinkRoutes } from './links/routes.js';
import { registerRedirectRoutes } from './redirect/handler.js';
import { registerSecurityHeaders } from './security/headers.js';
import { renderView } from './views/render.js';

export interface AppDeps {
  config: Config;
  db: Db;
}

/**
 * Composition root for the HTTP layer: plugins, route modules and the shared
 * error/not-found policy. Handlers live in their domain modules.
 */
export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    exposeHeadRoutes: false,
    trustProxy: deps.config.trustProxy,
    logger:
      deps.config.nodeEnv === 'test'
        ? false
        : {
            level: 'info',
            // Never log client addresses or cookies.
            serializers: {
              req: (request: { method: string; url: string }) => ({ method: request.method, url: request.url }),
              res: (reply: { statusCode: number }) => ({ statusCode: reply.statusCode }),
            },
          },
  });

  await app.register(cookie);
  await app.register(fastifyStatic, {
    root: fileURLToPath(new URL('../public', import.meta.url)),
    prefix: '/static/',
  });

  registerSecurityHeaders(app);
  registerHealthRoutes(app, deps);
  registerDevAuthRoutes(app, deps);
  registerLinkRoutes(app, deps);
  registerDashboardRoutes(app, deps);

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api/')) {
      return reply.code(404).send({ error: 'not_found', message: 'No such API route.' });
    }
    return reply.code(404).type('text/html').send(renderView('not-found', { title: 'Not found', slug: request.url }));
  });

  app.setErrorHandler<FastifyError>((error, request, reply) => {
    request.log.error({ err: error }, 'request failed');
    const status = error.statusCode !== undefined && error.statusCode >= 400 ? error.statusCode : 500;
    return reply.code(status).send({
      error: status === 500 ? 'internal_error' : 'request_error',
      message: status === 500 ? 'Something went wrong.' : error.message,
    });
  });

  // Registered last: /:slug is the catch-all for public link traffic.
  registerRedirectRoutes(app, deps);

  return app;
}
