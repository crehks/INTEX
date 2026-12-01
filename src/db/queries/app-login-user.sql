-- App query (not one of the IS 402 Q1-Q16): staff sign-in lookup.
-- Case-insensitive email match (uses the unique index on lower(email)). Deactivated
-- accounts are excluded here, so they fail sign-in exactly like a wrong password.
-- mfa_enabled_at is read for the TOTP step that follows the password check (Thursday).
SELECT user_id, password_hash, mfa_enabled_at
FROM app_user
WHERE lower(email) = lower($1)
  AND is_active = true;
