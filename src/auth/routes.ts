import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { formatRetryWindow, sendRateLimited, type RateLimits } from '../security/rate-limit.js';
import { readSpaDocument } from '../spa/document.js';
import {
  buildAuthorizeUrl,
  exchangeCodeForToken,
  fetchGithubUser,
  GithubAuthError,
} from './github.js';
import {
  clearSessionCookie,
  destroySession,
  isSecureRequest,
  rotateSession,
  SESSION_COOKIE,
  setSessionCookie,
} from './session.js';
import { upsertUser } from './users.js';

export const OAUTH_STATE_COOKIE = 'repoint_oauth_state';
const OAUTH_STATE_PATH = '/auth/github';
const OAUTH_STATE_TTL_SECONDS = 10 * 60;

interface AuthDeps {
  db: Db;
  config: Config;
  limits: RateLimits;
}

const callbackQuery = z.object({
  code: z.string().min(1).optional(),
  state: z.string().min(1).optional(),
  error: z.string().optional(),
});

function oauthConfigured(config: Config): boolean {
  return config.githubClientId !== '' && config.githubClientSecret !== '';
}

function callbackUrl(config: Config): string {
  return `${config.baseUrl}/auth/github/callback`;
}

/**
 * Sign-in navigation is browser-facing, so its 429 is the SPA login card,
 * not bare JSON. The document carries the reason as boot state.
 */
function rateLimitedLoginPage(retryAfterSeconds: number): string {
  return readSpaDocument({ loginError: 'rate' }).replace(
    '<title>Repoint</title>',
    `<title>Too many sign-in attempts (${formatRetryWindow(retryAfterSeconds)}) - Repoint</title>`,
  );
}

function secureCookie(request: FastifyRequest, config: Config): boolean {
  return isSecureRequest(request, config.nodeEnv);
}

/** Constant-time compare with a length guard: timingSafeEqual throws on unequal lengths. */
function stateMatches(expected: string | undefined, received: string | undefined): boolean {
  if (!expected || !received) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function registerAuthRoutes(app: FastifyInstance, deps: AuthDeps): void {
  app.get('/auth/github', async (request, reply) => {
    const limit = deps.limits.authAttempt(request.ip);
    if (!limit.allowed) {
      return sendRateLimited(reply, limit, {
        html: rateLimitedLoginPage(limit.retryAfterSeconds),
      });
    }

    const state = randomBytes(32).toString('base64url');
    reply.setCookie(OAUTH_STATE_COOKIE, state, {
      path: OAUTH_STATE_PATH,
      httpOnly: true,
      sameSite: 'lax',
      secure: secureCookie(request, deps.config),
      maxAge: OAUTH_STATE_TTL_SECONDS,
    });
    return reply
      .code(302)
      .header('cache-control', 'no-store')
      .header(
        'location',
        buildAuthorizeUrl({
          clientId: deps.config.githubClientId,
          callbackUrl: callbackUrl(deps.config),
          state,
        }),
      )
      .send();
  });

  app.get('/auth/github/callback', async (request, reply) => {
    const limit = deps.limits.authAttempt(request.ip);
    if (!limit.allowed) {
      return sendRateLimited(reply, limit, {
        html: rateLimitedLoginPage(limit.retryAfterSeconds),
      });
    }

    // Single-use: the state cookie is cleared on every callback outcome.
    reply.clearCookie(OAUTH_STATE_COOKIE, { path: OAUTH_STATE_PATH });

    // The status stays the real HTTP outcome; the SPA login card explains it
    // from the boot state instead of a second server-rendered login page.
    const fail = (status: number, reason: 'state' | 'code' | 'oauth' | 'exchange'): FastifyReply =>
      reply
        .code(status)
        .type('text/html')
        .header('cache-control', 'no-store')
        .send(readSpaDocument({ loginError: reason }));

    const parsed = callbackQuery.safeParse(request.query);
    const query = parsed.success ? parsed.data : {};
    if (!stateMatches(request.cookies[OAUTH_STATE_COOKIE], query.state)) {
      return fail(400, 'state');
    }
    if (!query.code) {
      return fail(400, 'code');
    }
    if (!oauthConfigured(deps.config)) {
      return fail(503, 'oauth');
    }

    try {
      const accessToken = await exchangeCodeForToken({
        clientId: deps.config.githubClientId,
        clientSecret: deps.config.githubClientSecret,
        code: query.code,
        callbackUrl: callbackUrl(deps.config),
      });
      const profile = await fetchGithubUser(accessToken);
      const userId = upsertUser(deps.db, profile);
      const session = rotateSession(
        deps.db,
        userId,
        deps.config.sessionSecret,
        request.cookies[SESSION_COOKIE],
      );
      setSessionCookie(reply, session, secureCookie(request, deps.config));
      return reply.code(302).header('cache-control', 'no-store').header('location', '/dashboard').send();
    } catch (error) {
      if (error instanceof GithubAuthError) return fail(502, 'exchange');
      throw error;
    }
  });

  app.post('/logout', async (request, reply) => {
    destroySession(deps.db, deps.config.sessionSecret, request.cookies[SESSION_COOKIE]);
    clearSessionCookie(reply);
    return reply.code(302).header('cache-control', 'no-store').header('location', '/').send();
  });
}
