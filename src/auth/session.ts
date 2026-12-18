import { createHmac, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from '../db/client.js';

export const SESSION_COOKIE = 'repoint_session';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface SessionUser {
  id: number;
  login: string;
  name: string | null;
  avatarUrl: string | null;
}

interface SessionUserRow {
  id: number;
  login: string;
  name: string | null;
  avatarUrl: string | null;
}

function hashToken(secret: string, token: string): string {
  return createHmac('sha256', secret).update(token).digest('hex');
}

export interface NewSession {
  token: string;
  expiresAt: Date;
}

export interface ResolvedSession extends NewSession {
  user: SessionUser;
}

export function createSession(db: Db, userId: number, secret: string, now = Date.now()): NewSession {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now + SESSION_TTL_MS);
  db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)').run(
    hashToken(secret, token),
    userId,
    expiresAt.toISOString(),
  );
  return { token, expiresAt };
}

/**
 * Looks up a live session and slides its expiry forward: a session dies after
 * 30 days of inactivity, not 30 days after sign-in. Returns null for a missing,
 * unknown or expired token.
 */
export function resolveSession(
  db: Db,
  secret: string,
  token: string | undefined,
  now = Date.now(),
): ResolvedSession | null {
  if (!token) return null;
  const id = hashToken(secret, token);
  const row = db
    .prepare(
      `SELECT u.id, u.login, u.name, u.avatar_url AS avatarUrl
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.expires_at > ?`,
    )
    .get(id, new Date(now).toISOString()) as SessionUserRow | undefined;
  if (!row) {
    // The presented token is either expired garbage or unknown. The expiry
    // predicate keeps this a no-op for unknown tokens while an expired row is
    // removed eagerly, between the periodic sweeps.
    db.prepare('DELETE FROM sessions WHERE id = ? AND expires_at <= ?').run(
      id,
      new Date(now).toISOString(),
    );
    return null;
  }

  const expiresAt = new Date(now + SESSION_TTL_MS);
  db.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?').run(expiresAt.toISOString(), id);
  return { user: row, token, expiresAt };
}

export function destroySession(db: Db, secret: string, token: string | undefined): void {
  if (!token) return;
  db.prepare('DELETE FROM sessions WHERE id = ?').run(hashToken(secret, token));
}

export function setSessionCookie(reply: FastifyReply, session: NewSession, secure: boolean): void {
  reply.setCookie(SESSION_COOKIE, session.token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure,
    expires: session.expiresAt,
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** Secure is mandatory in production; on other environments it follows the scheme. */
export function isSecureRequest(request: FastifyRequest, nodeEnv: string): boolean {
  return request.protocol === 'https' || nodeEnv === 'production';
}

export interface RequestSessionDeps {
  db: Db;
  config: { sessionSecret: string; nodeEnv: string };
}

/**
 * Resolves the caller's cookie session and slides its expiry onto the reply.
 * Null means signed out; every authed route answers 401 or a /login redirect
 * from that, and the cookie handling stays in one place.
 */
export function resolveRequestSession(
  request: FastifyRequest,
  reply: FastifyReply,
  deps: RequestSessionDeps,
): ResolvedSession | null {
  const session = resolveSession(deps.db, deps.config.sessionSecret, request.cookies[SESSION_COOKIE]);
  if (!session) return null;
  setSessionCookie(reply, session, isSecureRequest(request, deps.config.nodeEnv));
  return session;
}
