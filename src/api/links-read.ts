import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { resolveRequestSession } from '../auth/session.js';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { loadLinkDetail, type LinkDetail } from '../links/detail.js';
import { isExpired } from '../links/expiry.js';
import { repointAllowance } from '../links/limits.js';
import { listLinks, type LinkSummary } from '../links/service.js';

/** Public health vocabulary; anything else is "unknown", never a guess. */
export type Health = 'ok' | 'warn' | 'error' | 'unknown';

export function normalizeHealth(status: string | null): Health {
  return status === 'ok' || status === 'warn' || status === 'error' ? status : 'unknown';
}

export interface LinkListJsonItem {
  slug: string;
  shortUrl: string;
  targetUrl: string | null;
  version: number | null;
  health: Health;
  repointCount: number;
  /** null when the account's plan has no repoint cap. */
  repointsRemaining: number | null;
  humanClicks: number;
  createdAt: string;
  expiresAt: string | null;
  expired: boolean;
}

export interface LinkHistoryJsonItem {
  version: number;
  targetUrl: string;
  health: Health;
  healthDetail: string | null;
  actorLogin: string | null;
  createdAt: string;
  /** The version this one replaced, from the audit event; null for v1 or a missing event. */
  transitionFrom: number | null;
  isCurrent: boolean;
}

export interface LinkDetailJson {
  link: {
    slug: string;
    shortUrl: string;
    ownerLogin: string;
    createdAt: string;
    expiresAt: string | null;
    expired: boolean;
    target: {
      version: number | null;
      url: string | null;
      health: Health;
      healthDetail: string | null;
    } | null;
    /** null when the account's plan has no repoint cap. */
    repointsLeft: number | null;
    repointLimit: number | null;
    lastRepointWarning: boolean;
    limitReached: boolean;
    repointDisabled: boolean;
    repointDisabledReason: string | null;
  };
  history: LinkHistoryJsonItem[];
  historyCount: number;
  hasRepoints: boolean;
}

const linkParams = z.object({ slug: z.string().min(1) });

function sendError(reply: FastifyReply, status: number, error: string): FastifyReply {
  return reply.code(status).header('cache-control', 'no-store').send({ error });
}

function listItem(link: LinkSummary, baseUrl: string): LinkListJsonItem {
  return {
    slug: link.slug,
    shortUrl: `${baseUrl}/${link.slug}`,
    targetUrl: link.targetUrl,
    version: link.version,
    health: normalizeHealth(link.healthStatus),
    repointCount: link.repointCount,
    repointsRemaining: link.repointsRemaining,
    humanClicks: link.humanClicks,
    createdAt: link.createdAt,
    expiresAt: link.expiresAt,
    expired: isExpired(link.expiresAt),
  };
}

function eventByNewVersion(detail: LinkDetail): Map<number, LinkDetail['events'][number]> {
  const byVersion = new Map<number, LinkDetail['events'][number]>();
  for (const event of detail.events) {
    if (event.newVersion !== null) byVersion.set(event.newVersion, event);
  }
  return byVersion;
}

function detailJson(detail: LinkDetail, baseUrl: string, repointLimit: number): LinkDetailJson {
  const { remaining: repointsLeft } = repointAllowance(
    detail.ownerPlan,
    detail.repointCount,
    repointLimit,
  );
  // null (uncapped) is never 0, so the cap state needs no plan branch.
  const limitReached = repointsLeft === 0;
  const expired = isExpired(detail.expiresAt);
  const events = eventByNewVersion(detail);

  const history = detail.targets.map((target): LinkHistoryJsonItem => {
    const event = events.get(target.version);
    return {
      version: target.version,
      targetUrl: target.targetUrl,
      health: normalizeHealth(target.healthStatus),
      healthDetail: target.healthDetail,
      // The audit actor owns the swap; the target creator is the fallback for
      // the original version or an event whose user was deleted.
      actorLogin: event?.actorLogin ?? target.creatorLogin,
      createdAt: target.createdAt,
      transitionFrom: event && event.oldVersion !== null ? event.oldVersion : null,
      isCurrent: target.id === detail.activeTargetId,
    };
  });

  return {
    link: {
      slug: detail.slug,
      shortUrl: `${baseUrl}/${detail.slug}`,
      ownerLogin: detail.ownerLogin,
      createdAt: detail.createdAt,
      expiresAt: detail.expiresAt,
      expired,
      target:
        detail.activeTargetId === null
          ? null
          : {
              version: detail.activeVersion,
              url: detail.activeTargetUrl,
              health: normalizeHealth(detail.activeHealthStatus),
              healthDetail: detail.activeHealthDetail,
            },
      repointsLeft,
      repointLimit: repointsLeft === null ? null : repointLimit,
      lastRepointWarning: repointsLeft === 1,
      limitReached,
      repointDisabled: expired || limitReached,
      repointDisabledReason: expired
        ? 'This link has expired, so its target can no longer be changed.'
        : limitReached
          ? 'The free repoint limit is reached. Upgrading is not available yet.'
          : null,
    },
    history,
    historyCount: history.length,
    hasRepoints: detail.targets.length > 1,
  };
}

export function registerLinkReadRoutes(app: FastifyInstance, deps: { db: Db; config: Config }): void {
  app.get('/api/links', async (request, reply) => {
    const session = resolveRequestSession(request, reply, deps);
    if (!session) return sendError(reply, 401, 'unauthorized');

    const items = listLinks(deps.db, session.user.id, deps.config.freeRepointLimit).map((link) =>
      listItem(link, deps.config.baseUrl),
    );
    return reply.header('cache-control', 'no-store').send({ items, count: items.length });
  });

  app.get('/api/links/:slug', async (request, reply) => {
    const session = resolveRequestSession(request, reply, deps);
    if (!session) return sendError(reply, 401, 'unauthorized');

    const params = linkParams.safeParse(request.params);
    if (!params.success) return sendError(reply, 404, 'not_found');

    const outcome = loadLinkDetail(deps.db, params.data.slug, session.user.id);
    if (outcome.status === 'not_found') return sendError(reply, 404, 'not_found');
    if (outcome.status === 'forbidden') return sendError(reply, 403, 'forbidden');

    return reply
      .header('cache-control', 'no-store')
      .send(detailJson(outcome.detail, deps.config.baseUrl, deps.config.freeRepointLimit));
  });
}
