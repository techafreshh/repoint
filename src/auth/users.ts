import type { Db } from '../db/client.js';

/** The identity fields GitHub (or the dev bypass) gives us for one account. */
export interface UserProfile {
  githubId: string;
  login: string;
  name: string | null;
  avatarUrl: string | null;
}

/**
 * Persists one identity by its stable GitHub id and returns the local row id.
 * The profile fields are refreshed on every sign-in; the id never changes.
 */
export function upsertUser(db: Db, profile: UserProfile): number {
  const row = db
    .prepare(
      `INSERT INTO users (github_id, login, name, avatar_url)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(github_id) DO UPDATE SET
         login = excluded.login,
         name = excluded.name,
         avatar_url = excluded.avatar_url
       RETURNING id`,
    )
    .get(profile.githubId, profile.login, profile.name, profile.avatarUrl) as { id: number };
  return row.id;
}
