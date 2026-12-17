import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/client.js';
import { VERSION } from '../version.js';
import { checkDatabase } from './service.js';

export function registerHealthRoutes(app: FastifyInstance, deps: { db: Db }): void {
  app.get('/healthz', async (_request, reply) => {
    const health = checkDatabase(deps.db);
    return reply
      .code(health.ok ? 200 : 503)
      .send({ ...health, version: VERSION, uptime: process.uptime() });
  });
}
