import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDb, openReadOnlyDb } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';

let dir: string;
let dbPath: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'repoint-db-client-'));
  dbPath = join(dir, 'app.db');
  const db = openDb(dbPath);
  migrate(db);
  db.close();
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('openReadOnlyDb', () => {
  it('reads a migrated database', () => {
    const db = openReadOnlyDb(dbPath);
    try {
      expect(db.prepare('SELECT COUNT(*) AS count FROM links').get()).toEqual({ count: 0 });
    } finally {
      db.close();
    }
  });

  it('refuses writes', () => {
    const db = openReadOnlyDb(dbPath);
    try {
      expect(() =>
        db.prepare('INSERT INTO users (github_id, login) VALUES (?, ?)').run('gh-1', 'reader'),
      ).toThrow(/readonly/i);
    } finally {
      db.close();
    }
  });

  it('never creates a missing database file', () => {
    const missing = join(dir, 'missing.db');
    expect(() => openReadOnlyDb(missing)).toThrow();
    expect(existsSync(missing)).toBe(false);
  });
});
