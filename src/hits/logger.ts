import { labelBot } from './bot-rules.js';
import { classifyUserAgent } from './device.js';
import { visitorHash } from './visitor-hash.js';
import type { HitWriter } from './writer.js';

/** The request facts a hit needs; FastifyRequest satisfies this structurally. */
export interface HitRequest {
  method: string;
  url: string;
  ip: string;
  headers: { 'user-agent'?: string; referer?: string };
}

export interface HitLink {
  id: number;
  slug: string;
}

export interface HitTarget {
  id: number;
  version: number;
}

export type HitRecorder = (
  request: HitRequest,
  link: HitLink,
  target: HitTarget,
  status: number,
) => void;

export interface HitLoggerDeps {
  writer: HitWriter;
  ipHashSecret: string;
  now?: () => number;
}

/**
 * Composes one raw hit from the request and the target version that answered.
 * Writer errors propagate; the HTTP caller owns the "never break the redirect"
 * isolation so this module stays a pure mapping step.
 */
export function createHitLogger(deps: HitLoggerDeps): HitRecorder {
  const clock = deps.now ?? Date.now;
  return (request, link, target, status) => {
    const at = clock();
    const userAgent = request.headers['user-agent'];
    const botName = labelBot(userAgent);
    const { deviceClass, family } = classifyUserAgent(userAgent, botName);

    deps.writer({
      linkId: link.id,
      targetId: target.id,
      ts: new Date(at).toISOString(),
      method: request.method,
      // Query strings can carry OAuth codes or tokens; only the path is kept.
      path: request.url.split('?')[0] ?? '/',
      status,
      userAgent: userAgent ?? null,
      referer: request.headers.referer ?? null,
      deviceClass,
      botName,
      visitorHash: visitorHash(deps.ipHashSecret, request.ip, family, at),
      isDuplicate: 0,
    });
  };
}
