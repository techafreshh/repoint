import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { isSecureRequest, resolveSession, SESSION_COOKIE, setSessionCookie } from '../auth/session.js';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { sendRateLimited, type RateLimits } from '../security/rate-limit.js';
import { isHttpUrl, isValidSlug } from './slug.js';
import { createLink, SlugTakenError } from './service.js';

const MAX_TARGET_LENGTH = 2048;

const createLinkBody = z
  .object({
    slug: z.string(),
    targetUrl: z.string(),
    // Accepted so a form-encoded client can carry the CSRF token; the guard
    // reads it, the handler does not.
    _csrf: z.string().optional(),
  })
  .strict();

export function registerLinkRoutes(
  app: FastifyInstance,
  deps: { db: Db; config: Config; limits: RateLimits },
): void {
  app.post('/api/links', async (request, reply) => {
    const session = resolveSession(
      deps.db,
      deps.config.sessionSecret,
      request.cookies[SESSION_COOKIE],
    );
    if (!session) {
      return reply.code(401).send({ error: 'unauthorized', message: 'Sign in before creating a link.' });
    }
    setSessionCookie(reply, session, isSecureRequest(request, deps.config.nodeEnv));
    const user = session.user;

    // Counted per account before validation: a burst of malformed requests is
    // still abuse, and the 11th attempt must be 429 even if earlier ones were 409.
    const limit = deps.limits.createLink(user.id);
    if (!limit.allowed) return sendRateLimited(reply, limit);

    const parsed = createLinkBody.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'invalid_body',
        message: 'Expected JSON {"slug":"...","targetUrl":"..."}.',
      });
    }

    const { slug } = parsed.data;
    const rawTarget = parsed.data.targetUrl.trim();

    if (!isValidSlug(slug)) {
      return reply.code(400).send({
        error: 'invalid_slug',
        message: 'Slug must be 3-40 characters of [a-z0-9-] and not a reserved route.',
      });
    }
    if (rawTarget.length === 0 || rawTarget.length > MAX_TARGET_LENGTH || !isHttpUrl(rawTarget)) {
      return reply.code(400).send({
        error: 'invalid_target',
        message: 'Target must be an http(s) URL of at most 2048 characters.',
      });
    }

    // Store the serialized URL: href percent-encodes non-ASCII and IDNA-encodes
    // the host, so the target is always safe to echo in a Location header.
    const targetUrl = new URL(rawTarget).href;

    try {
      const link = createLink(deps.db, {
        userId: user.id,
        slug,
        targetUrl,
        baseUrl: deps.config.baseUrl,
        repointLimit: deps.config.freeRepointLimit,
      });
      return reply.code(201).send(link);
    } catch (error) {
      if (error instanceof SlugTakenError) {
        return reply.code(409).send({ error: 'slug_taken', message: error.message });
      }
      throw error;
    }
  });
}
