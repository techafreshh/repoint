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
  /** The HMAC row id, so handlers can address the presented session without its token. */
  id: string;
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
  return { id, user: row, token, expiresAt };
}

export function destroySession(db: Db, secret: string, token: string | undefined): void {
  if (!token) return;
  db.prepare('DELETE FROM sessions WHERE id = ?').run(hashToken(secret, token));
}

export interface SessionSummary {
  id: string;
  createdAt: string;
  expiresAt: string;
  lastActiveAt: string;
  current: boolean;
}

interface SessionSummaryRow {
  id: string;
  createdAt: string;
  expiresAt: string;
}

/**
 * Replaces the session the browser presented with a fresh one. Re-login must
 * never leave the previous cookie usable, and the swap is one transaction so a
 * failed insert cannot sign the visitor out.
 */
export function rotateSession(
  db: Db,
  userId: number,
  secret: string,
  previousToken: string | undefined,
  now = Date.now(),
): NewSession {
  return db.transaction(() => {
    destroySession(db, secret, previousToken);
    return createSession(db, userId, secret, now);
  })();
}

/**
 * Live sessions for one account, most recently active first. Expired rows are
 * deleted on read (the same eager cleanup resolveSession does); `expires_at`
 * always equals last activity + the TTL, so the last-active time is derived
 * instead of stored twice.
 */
export function listSessions(
  db: Db,
  userId: number,
  currentId: string,
  now = Date.now(),
): SessionSummary[] {
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?').run(
    userId,
    new Date(now).toISOString(),
  );
  const rows = db
    .prepare(
      `SELECT id, created_at AS createdAt, expires_at AS expiresAt
       FROM sessions
       WHERE user_id = ?
       ORDER BY expires_at DESC, id`,
    )
    .all(userId) as SessionSummaryRow[];
  return rows.map((row) => ({
    id: row.id,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    lastActiveAt: new Date(Date.parse(row.expiresAt) - SESSION_TTL_MS).toISOString(),
    current: row.id === currentId,
  }));
}

/** Deletes one session only when it belongs to the account; false means unknown or foreign. */
export function revokeSession(db: Db, userId: number, id: string): boolean {
  return db.prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?').run(id, userId).changes > 0;
}

/** Signs out every other browser of the account and returns how many died. */
export function revokeOtherSessions(db: Db, userId: number, currentId: string): number {
  return db.prepare('DELETE FROM sessions WHERE user_id = ? AND id <> ?').run(userId, currentId).changes;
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
