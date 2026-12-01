-- App query (not one of the IS 402 Q1-Q16): staff sign-in lookup.
-- Case-insensitive email match (uses the unique index on lower(email)). Deactivated
-- accounts are excluded here, so they fail sign-in exactly like a wrong password.
-- mfa_enabled_at is read for the TOTP step that follows the password check (Thursday).
-- role picks where a sign-in with no return page lands: field staff (viewer) on /field,
-- editors and admins on the dashboard (one sign-in page for both, design notes 2026-12-01).
SELECT user_id, role, password_hash, mfa_enabled_at
FROM app_user
WHERE lower(email) = lower($1)
  AND is_active = true;
