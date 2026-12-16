import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/client.js';
import { VERSION } from '../version.js';

export function registerHealthRoutes(app: FastifyInstance, deps: { db: Db }): void {
  app.get('/healthz', async (_request, reply) => {
    try {
      deps.db.prepare('SELECT 1').get();
      return reply.code(200).send({ ok: true, db: 'ok', version: VERSION, uptime: process.uptime() });
    } catch {
      return reply.code(503).send({ ok: false, db: 'error', version: VERSION, uptime: process.uptime() });
    }
  });
}
