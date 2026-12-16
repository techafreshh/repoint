import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';

function seededDb() {
  const db = openDb(':memory:');
  migrate(db);
  db.prepare("INSERT INTO users (github_id, login) VALUES ('u1', 'alice')").run();
  return db;
}

describe('migrate', () => {
  it('applies the initial migration once and is idempotent', () => {
    const db = openDb(':memory:');
    expect(migrate(db)).toEqual(['001_initial.sql']);
    expect(migrate(db)).toEqual([]);
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all() as Array<{ name: string }>;
    expect(tables.map((row) => row.name)).toEqual(
      expect.arrayContaining(['links', 'link_targets', 'schema_migrations', 'sessions', 'users']),
    );
    db.close();
  });

  it('enforces the unique link slug', () => {
    const db = seededDb();
    db.prepare("INSERT INTO links (user_id, slug) VALUES (1, 'walk')").run();
    expect(() => db.prepare("INSERT INTO links (user_id, slug) VALUES (1, 'walk')").run()).toThrow(/UNIQUE/);
    db.close();
  });

  it('enforces foreign keys', () => {
    const db = seededDb();
    expect(() => db.prepare("INSERT INTO links (user_id, slug) VALUES (999, 'orphan')").run()).toThrow(
      /FOREIGN KEY/,
    );
    db.close();
  });

  it('opens a file-backed database in WAL mode with foreign keys on', () => {
    const dir = mkdtempSync(join(tmpdir(), 'repoint-wal-'));
    const db = openDb(join(dir, 'wal.db'));
    try {
      expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
      expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
