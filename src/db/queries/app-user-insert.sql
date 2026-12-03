-- App query: add a staff account (admin only) and log it, in one statement.
-- $1 email, $2 display name, $3 role, $4 password hash of the temporary password, $5 acting admin.
-- must_change_password = true, so the new person picks their own password at first sign-in.
-- A duplicate email (unique index on lower(email)) raises 23505; the route turns that into a plain message.
WITH ins AS (
  INSERT INTO app_user (email, display_name, role, password_hash, is_active, show_on_contact_page, must_change_password)
  VALUES (lower($1), $2, $3, $4, true, false, true)
  RETURNING user_id, email, role),
logged AS (
  INSERT INTO audit_log (actor_user_id, action, entity_table, entity_id, detail)
  SELECT $5, 'user_create', 'app_user', user_id::text, 'Created ' || role || ' account for ' || email FROM ins)
SELECT user_id FROM ins;
