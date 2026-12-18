-- Retention deletes hits by age alone (ts < cutoff). The (link_id, ts) index
-- has the wrong leading column for that range, so without this index the daily
-- job would scan the whole append-only log while holding the write lock.
CREATE INDEX IF NOT EXISTS hits_ts_idx ON hits(ts);
