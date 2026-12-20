import { parse as parseQuery } from 'node:querystring';
import { fileURLToPath } from 'node:url';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { registerAnalyticsReadRoutes } from './api/analytics-read.js';
import { registerCsrfApiRoutes } from './api/csrf.js';
import { registerExportRoutes } from './api/exports.js';
import { registerHitsReadRoutes } from './api/hits-read.js';
import { registerLinkReadRoutes } from './api/links-read.js';
import { registerMeRoutes } from './api/me.js';
import { registerQrRoutes } from './api/qr.js';
import { registerSessionApiRoutes } from './api/sessions.js';
import { registerCsrfGuard } from './auth/csrf.js';
import { registerDevAuthRoutes } from './auth/dev.js';
import { registerAuthRoutes } from './auth/routes.js';
import type { Config } from './config.js';
import { createShellPageRenderer } from './dashboard/shell.js';
import type { Db } from './db/client.js';
import { registerHealthRoutes } from './health/routes.js';
import type { CheckFn } from './health/types.js';
import type { HitWriter } from './hits/writer.js';
import { registerLinkRoutes } from './links/routes.js';
import { registerRedirectRoutes } from './redirect/handler.js';
import { registerSecurityHeaders } from './security/headers.js';
import { registerSpaRoutes } from './spa/routes.js';
import { createRateLimits } from './security/rate-limit.js';

export interface AppDeps {
  config: Config;
  db: Db;
  /** Test seam for the outbound health probe; production omits it. */
  checkTarget?: CheckFn;
  /** Test seam for the raw hit insert; production omits it. */
  hitWriter?: HitWriter;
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
            // Never log client addresses, cookies or query strings: the
            // OAuth callback carries a code and state in the query.
            serializers: {
              req: (request: { method: string; url: string }) => ({
                method: request.method,
                url: request.url.split('?')[0],
              }),
              res: (reply: { statusCode: number }) => ({ statusCode: reply.statusCode }),
            },
          },
  });

  await app.register(cookie);
  // HTML forms (the sign-out button) submit urlencoded bodies; Fastify only
  // parses JSON and text out of the box.
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string' },
    (_request, body, done) => {
      done(null, parseQuery(typeof body === 'string' ? body : body.toString('utf8')));
    },
  );
  await app.register(fastifyStatic, {
    root: fileURLToPath(new URL('../public', import.meta.url)),
    prefix: '/static/',
  });

  registerSecurityHeaders(app);
  // One request-scoped renderer for every error page, so a 403/404 keeps the
  // visitor's identity and navigation instead of a signed-out shell.
  const renderPage = createShellPageRenderer(deps);
  registerCsrfGuard(app, { config: deps.config, renderPage });
  // One limiter instance for the process: both policies share the daily-salt
  // key derivation but keep separate buckets.
  const limits = createRateLimits({
    secret: deps.config.ipHashSecret,
    createLimit: deps.config.createRateLimit,
  });
  registerHealthRoutes(app, deps);
  registerDevAuthRoutes(app, deps);
  registerSpaRoutes(app, deps);
  registerAuthRoutes(app, { ...deps, limits });
  registerCsrfApiRoutes(app, deps);
  registerMeRoutes(app, deps);
  registerLinkReadRoutes(app, deps);
  registerAnalyticsReadRoutes(app, deps);
  registerHitsReadRoutes(app, deps);
  registerSessionApiRoutes(app, { ...deps, limits });
  registerExportRoutes(app, deps);
  registerQrRoutes(app, deps);
  registerLinkRoutes(app, { ...deps, limits });
  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api/')) {
      return reply.code(404).send({ error: 'not_found', message: 'No such API route.' });
    }
    return reply
      .code(404)
      .type('text/html')
      .header('cache-control', 'no-store')
      .send(renderPage(request, reply, 'not-found', { title: 'Not found', slug: request.url }));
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
  registerRedirectRoutes(app, { ...deps, renderPage });

  return app;
}
