-- Homepage story curation. Run once against an existing database as schema owner,
-- then re-run db/app-role.sql. This migration does not insert story or consent data.
ALTER TABLE content_item ADD COLUMN IF NOT EXISTS home_featured_order smallint;
ALTER TABLE content_item DROP CONSTRAINT IF EXISTS content_item_home_featured_order_ck;
ALTER TABLE content_item ADD CONSTRAINT content_item_home_featured_order_ck
  CHECK (home_featured_order IS NULL OR (content_type = 'story' AND home_featured_order BETWEEN 1 AND 3));
CREATE UNIQUE INDEX IF NOT EXISTS content_item_home_featured_order_uq
  ON content_item (home_featured_order) WHERE content_type = 'story' AND home_featured_order IS NOT NULL;
