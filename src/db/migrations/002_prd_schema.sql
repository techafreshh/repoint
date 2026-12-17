-- PRD data model completion on top of 001_initial.sql. 001 is already applied
-- in deployed databases, so this file only adds (ALTER/CREATE IF NOT EXISTS);
-- the runner records it once in schema_migrations and never re-applies it.
-- Later issues add columns through new migration files, never by editing this.

-- Health results belong to an immutable target version (PRD 7.5).
ALTER TABLE link_targets ADD COLUMN health_status TEXT;
ALTER TABLE link_targets ADD COLUMN health_detail TEXT;
ALTER TABLE link_targets ADD COLUMN health_checked_at TEXT;

-- Slugs are unique case-insensitively (PRD 7.2). The column keeps its binary
-- collation so the redirect lookup is unchanged; only uniqueness is NOCASE.
CREATE UNIQUE INDEX IF NOT EXISTS links_slug_nocase_idx ON links(slug COLLATE NOCASE);
-- Named index on the lookup column: UNIQUE already created an anonymous one,
-- but the contract's index list must be introspectable by name.
CREATE INDEX IF NOT EXISTS links_slug_idx ON links(slug);

-- (link_id, version) is already UNIQUE on the table; name the index too.
CREATE INDEX IF NOT EXISTS link_targets_link_id_version_idx ON link_targets(link_id, version);

-- Append-only raw hit log (PRD 6.4, 7.6). No IP is ever stored: visitor_hash
-- is the truncated HMAC. target_id is the authoritative parent and preserves
-- the version that was live. link_id is the denormalized copy the
-- (link_id, ts) index and dashboard need, so it may be null during backfills.
CREATE TABLE IF NOT EXISTS hits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  link_id INTEGER REFERENCES links(id),
  target_id INTEGER NOT NULL REFERENCES link_targets(id),
  ts TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  method TEXT NOT NULL DEFAULT 'GET',
  path TEXT NOT NULL DEFAULT '/',
  status INTEGER,
  user_agent TEXT,
  referer TEXT,
  device_class TEXT,
  bot_name TEXT,
  visitor_hash TEXT,
  is_duplicate INTEGER NOT NULL DEFAULT 0 CHECK (is_duplicate IN (0, 1))
);

CREATE INDEX IF NOT EXISTS hits_link_id_ts_idx ON hits(link_id, ts);
CREATE INDEX IF NOT EXISTS hits_target_id_idx ON hits(target_id);

-- Audit trail (PRD 6.4). Rows outlive the link/user they describe, so the
-- references are nullable and SET NULL on delete; payload_json is JSON text.
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  link_id INTEGER REFERENCES links(id) ON DELETE SET NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
