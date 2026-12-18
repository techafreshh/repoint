import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../../src/db/client.js';
import { migrate } from '../../src/db/migrate.js';

const MIGRATIONS_DIR = fileURLToPath(new URL('../../src/db/migrations', import.meta.url));

function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort();
}

function tableNames(db: Db): string[] {
  const rows = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all() as Array<{ name: string }>;
  return rows.map((row) => row.name);
}

function schemaDump(db: Db): string {
  const rows = db
    .prepare(
      "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name",
    )
    .all();
  return JSON.stringify(rows);
}

function columnNames(db: Db, table: string): string[] {
  const rows = db.prepare(`PRAGMA table_info('${table}')`).all() as Array<{ name: string }>;
  return rows.map((row) => row.name);
}

function indexNames(db: Db, table: string): string[] {
  const rows = db.prepare(`PRAGMA index_list('${table}')`).all() as Array<{ name: string }>;
  return rows.map((row) => row.name);
}

function seededDb(): Db {
  const db = openDb(':memory:');
  migrate(db);
  db.prepare("INSERT INTO users (github_id, login) VALUES ('u1', 'alice')").run();
  return db;
}

function seedTarget(db: Db): { linkId: number; targetId: number } {
  db.prepare("INSERT INTO links (user_id, slug) VALUES (1, 'walk')").run();
  const link = db.prepare("SELECT id FROM links WHERE slug = 'walk'").get() as { id: number };
  db.prepare("INSERT INTO link_targets (link_id, version, target_url) VALUES (?, 1, 'https://example.com')").run(
    link.id,
  );
  const target = db.prepare('SELECT id FROM link_targets WHERE link_id = ? AND version = 1').get(link.id) as {
    id: number;
  };
  return { linkId: link.id, targetId: target.id };
}

describe('migrate', () => {
  it('applies every migration once and is idempotent', () => {
    const db = openDb(':memory:');
    expect(migrate(db)).toEqual(migrationFiles());
    expect(migrate(db)).toEqual([]);
    const versions = db
      .prepare('SELECT version FROM schema_migrations ORDER BY version')
      .all() as Array<{ version: string }>;
    expect(versions.map((row) => row.version)).toEqual(migrationFiles());
    db.close();
  });

  it('creates exactly the seven PRD tables', () => {
    const db = openDb(':memory:');
    migrate(db);
    expect(tableNames(db)).toEqual([
      'events',
      'hits',
      'link_targets',
      'links',
      'schema_migrations',
      'sessions',
      'users',
    ]);
    db.close();
  });

  it('adds the PRD columns to hits, events and link_targets', () => {
    const db = openDb(':memory:');
    migrate(db);
    expect(columnNames(db, 'hits')).toEqual(
      expect.arrayContaining([
        'link_id',
        'target_id',
        'ts',
        'method',
        'path',
        'status',
        'user_agent',
        'referer',
        'device_class',
        'bot_name',
        'visitor_hash',
        'is_duplicate',
      ]),
    );
    expect(columnNames(db, 'events')).toContain('payload_json');
    expect(columnNames(db, 'users')).toContain('link_limit_override');
    expect(columnNames(db, 'link_targets')).toEqual(
      expect.arrayContaining(['health_status', 'health_detail', 'health_checked_at']),
    );
    db.close();
  });

  it('leaves the schema and bookkeeping unchanged on a second run', () => {
    const db = openDb(':memory:');
    migrate(db);
    const before = {
      schema: schemaDump(db),
      rows: db.prepare('SELECT version, applied_at FROM schema_migrations ORDER BY version').all(),
    };
    expect(migrate(db)).toEqual([]);
    expect(schemaDump(db)).toBe(before.schema);
    expect(db.prepare('SELECT version, applied_at FROM schema_migrations ORDER BY version').all()).toEqual(
      before.rows,
    );
    db.close();
  });

  it('is idempotent across connections on a file-backed database', () => {
    const dir = mkdtempSync(join(tmpdir(), 'repoint-migrate-'));
    const path = join(dir, 'repoint.db');
    try {
      const first = openDb(path);
      migrate(first);
      const before = schemaDump(first);
      first.close();

      const second = openDb(path);
      expect(migrate(second)).toEqual([]);
      expect(schemaDump(second)).toBe(before);
      second.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rolls back a failing migration and does not record it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'repoint-migrations-'));
    const db = openDb(':memory:');
    try {
      writeFileSync(join(dir, '001_ok.sql'), 'CREATE TABLE ok (id INTEGER);\n');
      writeFileSync(join(dir, '002_bad.sql'), 'CREATE TABLE bad (id INTEGER);\nCREATE TABLE bad (id INTEGER);\n');
      expect(() => migrate(db, dir)).toThrow();
      const versions = db
        .prepare('SELECT version FROM schema_migrations ORDER BY version')
        .all() as Array<{ version: string }>;
      expect(versions.map((row) => row.version)).toEqual(['001_ok.sql']);
      expect(tableNames(db)).not.toContain('bad');
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces the unique link slug', () => {
    const db = seededDb();
    db.prepare("INSERT INTO links (user_id, slug) VALUES (1, 'walk')").run();
    expect(() => db.prepare("INSERT INTO links (user_id, slug) VALUES (1, 'walk')").run()).toThrow(/UNIQUE/);
    db.close();
  });

  it('enforces case-insensitive slug uniqueness', () => {
    const db = seededDb();
    db.prepare("INSERT INTO links (user_id, slug) VALUES (1, 'Walk')").run();
    expect(() => db.prepare("INSERT INTO links (user_id, slug) VALUES (1, 'walk')").run()).toThrow(/UNIQUE/);
    expect(() => db.prepare("INSERT INTO links (user_id, slug) VALUES (1, 'WALK')").run()).toThrow(/UNIQUE/);
    db.close();
  });

  it('enforces unique (link_id, version)', () => {
    const db = seededDb();
    const { linkId } = seedTarget(db);
    expect(() =>
      db
        .prepare("INSERT INTO link_targets (link_id, version, target_url) VALUES (?, 1, 'https://other.example')")
        .run(linkId),
    ).toThrow(/UNIQUE/);
    db.close();
  });

  it('enforces foreign keys', () => {
    const db = seededDb();
    expect(() => db.prepare("INSERT INTO links (user_id, slug) VALUES (999, 'orphan')").run()).toThrow(
      /FOREIGN KEY/,
    );
    db.close();
  });

  it('enforces hits.target_id and hits.link_id foreign keys', () => {
    const db = seededDb();
    expect(() => db.prepare('INSERT INTO hits (target_id) VALUES (999)').run()).toThrow(/FOREIGN KEY/);

    const { linkId, targetId } = seedTarget(db);
    expect(() => db.prepare('INSERT INTO hits (target_id) VALUES (?)').run(targetId)).not.toThrow();
    expect(() => db.prepare('INSERT INTO hits (link_id, target_id) VALUES (999, ?)').run(targetId)).toThrow(
      /FOREIGN KEY/,
    );
    expect(() =>
      db.prepare('INSERT INTO hits (link_id, target_id) VALUES (?, ?)').run(linkId, targetId),
    ).not.toThrow();
    db.close();
  });

  it('exposes the contract indexes', () => {
    const db = openDb(':memory:');
    migrate(db);
    expect(indexNames(db, 'hits')).toEqual(
      expect.arrayContaining(['hits_link_id_ts_idx', 'hits_target_id_idx', 'hits_ts_idx']),
    );
    expect(indexNames(db, 'links')).toEqual(expect.arrayContaining(['links_slug_idx', 'links_slug_nocase_idx']));
    expect(indexNames(db, 'link_targets')).toContain('link_targets_link_id_version_idx');
    expect(indexNames(db, 'sessions')).toContain('sessions_expires_at_idx');
    db.close();
  });

  it('stores events.payload_json as JSON text', () => {
    const db = seededDb();
    db.prepare("INSERT INTO events (type, payload_json) VALUES ('link.created', ?)").run('{"slug":"walk"}');
    const row = db.prepare("SELECT payload_json FROM events WHERE type = 'link.created'").get() as {
      payload_json: string;
    };
    expect(JSON.parse(row.payload_json)).toEqual({ slug: 'walk' });
    db.close();
  });

  it('uses the hits index for link_id lookups ordered by ts', () => {
    const db = openDb(':memory:');
    migrate(db);
    const plan = db
      .prepare('EXPLAIN QUERY PLAN SELECT * FROM hits WHERE link_id = 1 ORDER BY ts')
      .all() as Array<{ detail: string }>;
    expect(plan.map((row) => row.detail).join('\n')).toMatch(/USING .*INDEX hits_link_id_ts_idx/);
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
