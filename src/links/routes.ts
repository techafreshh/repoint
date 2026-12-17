import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { isSecureRequest, resolveSession, SESSION_COOKIE, setSessionCookie } from '../auth/session.js';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { sendRateLimited, type RateLimits } from '../security/rate-limit.js';
import { FreeLinkLimitError } from './limits.js';
import { parseSlug } from './slug.js';
import { createLink, SlugTakenError } from './service.js';
import { parseExpiresAt, validateTarget } from './validation.js';

const createLinkBody = z
  .object({
    slug: z.string().optional(),
    targetUrl: z.string(),
    expiresAt: z.unknown().optional(),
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

    const { slug: rawSlug, targetUrl: rawTarget, expiresAt: rawExpiresAt } = parsed.data;

    // Validate in precedence order (slug, target, expiry) before the service's
    // duplicate and plan checks, so the most specific error wins.
    let slug: string | undefined;
    if (rawSlug !== undefined) {
      const parsedSlug = parseSlug(rawSlug);
      if (!parsedSlug.ok) return reply.code(400).send({ error: parsedSlug.error });
      slug = parsedSlug.slug;
    }
    const target = validateTarget(rawTarget);
    if (!target.ok) return reply.code(400).send({ error: target.error });
    const expires = parseExpiresAt(rawExpiresAt);
    if (!expires.ok) return reply.code(400).send({ error: expires.error });

    try {
      const link = createLink(deps.db, {
        userId: user.id,
        slug,
        targetUrl: target.url,
        expiresAt: expires.expiresAt,
        baseUrl: deps.config.baseUrl,
        repointLimit: deps.config.freeRepointLimit,
        freeLinkLimit: deps.config.freeLinkLimit,
      });
      return reply.code(201).send(link);
    } catch (error) {
      // Creation errors carry only the code; the UI owns the human copy.
      if (error instanceof SlugTakenError) return reply.code(409).send({ error: 'slug_taken' });
      if (error instanceof FreeLinkLimitError) return reply.code(409).send({ error: 'free_link_limit' });
      throw error;
    }
  });
}
