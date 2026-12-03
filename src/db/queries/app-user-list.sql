-- App query: every staff account for the Staff accounts page (admin only). password_hash is never read here.
SELECT user_id, email, display_name, role, is_active, mfa_enabled_at, must_change_password, created_at
FROM app_user
ORDER BY is_active DESC, lower(display_name);
