-- hits is the append-only raw log of one link, so a hard delete of that link
-- must take its hits with it. 002 gave hits plain REFERENCES clauses while
-- link_targets cascades from links, so DELETE FROM links died on
-- hits.target_id as soon as one hit existed. Events are the audit trail and
-- detach instead (link_id SET NULL); hits are analytics and cascade.
--
-- SQLite cannot ALTER a foreign key, so this rebuilds the table: identical
-- columns, defaults and CHECK, every row and id copied, the three contract
-- indexes and the AUTOINCREMENT high-water mark restored. It is a one-time
-- copy at boot (the log is bounded by RETENTION_DAYS) and re-running it is
-- safe - it only ever copies hits into hits_new.
CREATE TEMP TABLE hits_seq AS SELECT seq FROM sqlite_sequence WHERE name = 'hits';

CREATE TABLE hits_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  link_id INTEGER REFERENCES links(id) ON DELETE CASCADE,
  target_id INTEGER NOT NULL REFERENCES link_targets(id) ON DELETE CASCADE,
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

INSERT INTO hits_new
  (id, link_id, target_id, ts, method, path, status, user_agent, referer,
   device_class, bot_name, visitor_hash, is_duplicate)
  SELECT id, link_id, target_id, ts, method, path, status, user_agent, referer,
         device_class, bot_name, visitor_hash, is_duplicate
  FROM hits;

DROP TABLE hits;
ALTER TABLE hits_new RENAME TO hits;

CREATE INDEX hits_link_id_ts_idx ON hits(link_id, ts);
CREATE INDEX hits_target_id_idx ON hits(target_id);
CREATE INDEX hits_ts_idx ON hits(ts);

-- DROP TABLE removed hits' sqlite_sequence row; restore the old high-water
-- mark so a retired hit id is never handed out again.
DELETE FROM sqlite_sequence WHERE name = 'hits' AND EXISTS (SELECT 1 FROM hits_seq);
INSERT INTO sqlite_sequence (name, seq) SELECT 'hits', seq FROM hits_seq;
DROP TABLE hits_seq;
