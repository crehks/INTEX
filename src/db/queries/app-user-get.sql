-- App query: one staff account for its detail page (admin only). No password hash.
SELECT user_id, email, display_name, role, is_active, mfa_enabled_at, must_change_password, created_at
FROM app_user
WHERE user_id = $1;
