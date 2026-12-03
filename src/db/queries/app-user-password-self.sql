-- App query: a signed-in person changes their own password (also ends a forced change). Logged.
-- $1 user id, $2 hash of the new password.
WITH upd AS (
  UPDATE app_user SET password_hash = $2, must_change_password = false
  WHERE user_id = $1 AND is_active
  RETURNING user_id),
logged AS (
  INSERT INTO audit_log (actor_user_id, action, entity_table, entity_id, detail)
  SELECT user_id, 'password_change', 'app_user', user_id::text, 'Changed own password' FROM upd)
SELECT user_id FROM upd;
