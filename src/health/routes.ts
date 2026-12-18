import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/client.js';
import { VERSION } from '../version.js';
import { checkDatabase } from './service.js';

export function registerHealthRoutes(app: FastifyInstance, deps: { db: Db }): void {
  // HEAD is explicit: exposeHeadRoutes is off, so without it a HEAD probe would
  // fall through to the /:slug redirect route and read as a 404.
  app.route({
    method: ['GET', 'HEAD'],
    url: '/healthz',
    handler: async (_request, reply) => {
      const health = checkDatabase(deps.db);
      return reply
        .code(health.ok ? 200 : 503)
        .send({ ...health, version: VERSION, uptime: process.uptime() });
    },
  });
}
