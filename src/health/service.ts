import type { Db } from '../db/client.js';

export interface DatabaseHealth {
  ok: boolean;
  db: 'ok' | 'error';
}

/**
 * Liveness probe for the database: one cheap query, any driver error (closed
 * handle, corrupt file, locked out) means unhealthy rather than a crash.
 */
export function checkDatabase(db: Db): DatabaseHealth {
  try {
    db.prepare('SELECT 1').get();
    return { ok: true, db: 'ok' };
  } catch {
    return { ok: false, db: 'error' };
  }
}
