-- Staff accounts page: run ONCE on a database that already exists (the live RDS), as the schema owner, then re-run db/app-role.sql.
-- A fresh `npm run db:load` already has this column (it is in sr&c_schema.sql), so it does not need this file.
-- [extra, not from class: ALTER TABLE ... ADD COLUMN IF NOT EXISTS]
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS must_change_password boolean DEFAULT false NOT NULL;
