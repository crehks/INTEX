-- Delete inquiry + archive/delete updates: run ONCE on a database that already exists (the live RDS), as the schema owner,
-- then re-run db/app-role.sql (it holds the matching GRANTs, and is safe to run again). A fresh `npm run db:load` already has all of this.
-- [extra, not from class: ALTER TABLE ... ADD COLUMN IF NOT EXISTS]
ALTER TABLE content_item ADD COLUMN IF NOT EXISTS archived_at timestamptz;
