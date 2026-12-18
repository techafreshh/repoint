import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { resolveRequestSession } from '../auth/session.js';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { findLinkTargetState, type LinkTargetState } from '../links/targets.js';

const linkParams = z.object({ slug: z.string().min(1) });

export interface OwnedLinkDeps {
  db: Db;
  config: Config;
}

function sendError(reply: FastifyReply, status: number, error: string): FastifyReply {
  return reply.code(status).header('cache-control', 'no-store').send({ error });
}

/**
 * Owner-only resolution for the JSON download routes. Precedence is stated
 * once here: session (401) -> slug (404) -> ownership (403). It sends the
 * error reply itself and returns null; the caller only handles the happy path.
 */
export function resolveOwnedLink(
  request: FastifyRequest,
  reply: FastifyReply,
  deps: OwnedLinkDeps,
): LinkTargetState | null {
  const session = resolveRequestSession(request, reply, deps);
  if (!session) {
    sendError(reply, 401, 'unauthorized');
    return null;
  }

  const params = linkParams.safeParse(request.params);
  if (!params.success) {
    sendError(reply, 404, 'not_found');
    return null;
  }

  const link = findLinkTargetState(deps.db, params.data.slug);
  if (!link) {
    sendError(reply, 404, 'not_found');
    return null;
  }
  if (link.userId !== session.user.id) {
    sendError(reply, 403, 'forbidden');
    return null;
  }
  return link;
}
