-- App query: change a staff member's display name and role (admin only), and log it.
-- $1 user id, $2 display name, $3 role, $4 acting admin.
-- The NOT (...) guard refuses to demote the last active admin, so the site can never be left with nobody able to manage accounts.
-- No row back = the user was not found or the guard refused.
WITH upd AS (
  UPDATE app_user SET display_name = $2, role = $3::varchar
  WHERE user_id = $1
    AND NOT (role = 'admin' AND $3::varchar <> 'admin' AND is_active
             AND (SELECT count(*) FROM app_user WHERE role = 'admin' AND is_active) <= 1)
  RETURNING user_id, email, role),
logged AS (
  INSERT INTO audit_log (actor_user_id, action, entity_table, entity_id, detail)
  SELECT $4, 'user_update', 'app_user', user_id::text, 'Set role to ' || role || ' for ' || email FROM upd)
SELECT user_id FROM upd;
