-- App query (not one of the IS 402 Q1-Q16): reload the signed-in user on every
-- authenticated request. No row = the account was deactivated (or deleted) since sign-in,
-- and the session is ended on the spot. Role is read fresh so a role change applies at once.
SELECT user_id, display_name, role
FROM app_user
WHERE user_id = $1
  AND is_active = true;
