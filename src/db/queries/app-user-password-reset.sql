-- App query: an admin sets a new temporary password for someone, and it must be changed at their next sign-in. Logged.
-- $1 user id, $2 hash of the temporary password, $3 acting admin. The hash itself is never written to the audit log.
WITH upd AS (
  UPDATE app_user SET password_hash = $2, must_change_password = true
  WHERE user_id = $1
  RETURNING user_id, email),
logged AS (
  INSERT INTO audit_log (actor_user_id, action, entity_table, entity_id, detail)
  SELECT $3, 'password_reset', 'app_user', user_id::text, 'Temporary password set for ' || email FROM upd)
SELECT user_id FROM upd;
