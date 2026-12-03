-- App query: the stored hash of the signed-in user, so "change my password" can check the current password first.
SELECT password_hash
FROM app_user
WHERE user_id = $1
  AND is_active = true;
