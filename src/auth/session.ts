import { createHmac, randomBytes } from 'node:crypto';
import type { FastifyReply } from 'fastify';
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

export function findSessionUser(
  db: Db,
  secret: string,
  token: string | undefined,
  now = Date.now(),
): SessionUser | null {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.login, u.name, u.avatar_url AS avatarUrl
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.expires_at > ?`,
    )
    .get(hashToken(secret, token), new Date(now).toISOString()) as SessionUserRow | undefined;
  return row ?? null;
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
