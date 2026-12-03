-- App query: deactivate or reactivate a staff account (admin only), and log it.
-- $1 user id, $2 true = active / false = deactivated, $3 acting admin.
-- Accounts are never deleted: field entries, reviews, CRM notes and the audit log all point at them.
-- A deactivated account cannot sign in, and a session that is already open ends on its next click (app-session-user).
-- The guard refuses to deactivate the last active admin. No row back = not found or refused.
WITH upd AS (
  UPDATE app_user SET is_active = $2::boolean
  WHERE user_id = $1
    AND NOT ($2::boolean = false AND role = 'admin' AND is_active
             AND (SELECT count(*) FROM app_user WHERE role = 'admin' AND is_active) <= 1)
  RETURNING user_id, email, is_active),
logged AS (
  INSERT INTO audit_log (actor_user_id, action, entity_table, entity_id, detail)
  SELECT $3, CASE WHEN is_active THEN 'user_reactivate' ELSE 'user_deactivate' END, 'app_user', user_id::text,
         CASE WHEN is_active THEN 'Reactivated ' ELSE 'Deactivated ' END || email FROM upd)
SELECT user_id FROM upd;
