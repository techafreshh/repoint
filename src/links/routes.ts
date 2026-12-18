import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  isSecureRequest,
  resolveSession,
  SESSION_COOKIE,
  setSessionCookie,
  type ResolvedSession,
} from '../auth/session.js';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import type { CheckFn } from '../health/types.js';
import { sendRateLimited, type RateLimits } from '../security/rate-limit.js';
import { deleteLink } from './delete.js';
import { parseExpiresAt } from './expiry.js';
import { FreeLinkLimitError } from './limits.js';
import { repointLink } from './repoint.js';
import { parseSlug } from './slug.js';
import { createLink, SlugTakenError } from './service.js';
import { validateTarget } from './validation.js';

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

const linkParams = z.object({ slug: z.string().min(1) });

const repointBody = z
  .object({
    targetUrl: z.string(),
    confirmWarning: z.boolean().optional(),
    // Accepted for form-encoded clients; the CSRF guard reads it, the handler does not.
    _csrf: z.string().optional(),
  })
  .strict();

interface LinkRouteDeps {
  db: Db;
  config: Config;
}

/** Resolves the caller's session and slides its cookie; null means signed out. */
function requestSession(
  request: FastifyRequest,
  reply: FastifyReply,
  deps: LinkRouteDeps,
): ResolvedSession | null {
  const session = resolveSession(deps.db, deps.config.sessionSecret, request.cookies[SESSION_COOKIE]);
  if (!session) return null;
  setSessionCookie(reply, session, isSecureRequest(request, deps.config.nodeEnv));
  return session;
}

export function registerLinkRoutes(
  app: FastifyInstance,
  deps: { db: Db; config: Config; limits: RateLimits; checkTarget?: CheckFn },
): void {
  app.post('/api/links', async (request, reply) => {
    const session = requestSession(request, reply, deps);
    if (!session) {
      return reply.code(401).send({ error: 'unauthorized', message: 'Sign in before creating a link.' });
    }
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

  app.patch('/api/links/:slug/target', async (request, reply) => {
    const session = requestSession(request, reply, deps);
    if (!session) return reply.code(401).send({ error: 'unauthorized' });

    const params = linkParams.safeParse(request.params);
    if (!params.success) return reply.code(404).send({ error: 'not_found' });

    const body = repointBody.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid_body' });

    const target = validateTarget(body.data.targetUrl);
    if (!target.ok) return reply.code(400).send({ error: target.error });

    const outcome = await repointLink(deps.db, {
      slug: params.data.slug,
      userId: session.user.id,
      targetUrl: target.url,
      confirmWarning: body.data.confirmWarning ?? false,
      repointLimit: deps.config.freeRepointLimit,
      baseUrl: deps.config.baseUrl,
      check: deps.checkTarget,
    });

    switch (outcome.status) {
      case 'ok':
        return reply.code(200).send(outcome.link);
      case 'not_found':
        return reply.code(404).send({ error: 'not_found' });
      case 'forbidden':
        return reply.code(403).send({ error: 'forbidden' });
      case 'link_expired':
        return reply.code(409).send({ error: 'link_expired' });
      case 'no_op':
        return reply.code(400).send({ error: 'no_op' });
      case 'repoint_limit':
        return reply.code(409).send({ error: 'repoint_limit' });
      case 'health_warning':
        return reply.code(422).send({ error: 'health_warning', health: outcome.health });
    }
  });

  app.delete('/api/links/:slug', async (request, reply) => {
    const session = requestSession(request, reply, deps);
    if (!session) return reply.code(401).send({ error: 'unauthorized' });

    const params = linkParams.safeParse(request.params);
    if (!params.success) return reply.code(404).send({ error: 'not_found' });

    const outcome = deleteLink(deps.db, { slug: params.data.slug, userId: session.user.id });
    switch (outcome.status) {
      case 'deleted':
        return reply.code(204).send();
      case 'not_found':
        return reply.code(404).send({ error: 'not_found' });
      case 'forbidden':
        return reply.code(403).send({ error: 'forbidden' });
      case 'gone':
        return reply.code(410).send({ error: 'gone' });
    }
  });
}
