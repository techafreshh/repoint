-- Operator-only active-link override, written only by the admin CLI
-- (scripts/admin.ts -> src/links/admin.ts). NULL means "use the configured
-- plan limit" (FREE_LINK_LIMIT); -1 means unlimited; a non-negative value is
-- an explicit cap. Never exposed in the web UI.
ALTER TABLE users ADD COLUMN link_limit_override INTEGER;
