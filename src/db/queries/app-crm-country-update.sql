-- App query: set the account's country (stored on its primary contact, the one the list shows).
UPDATE contact SET country_code = $2
WHERE contact_id = (SELECT contact_id FROM contact WHERE account_id = $1 ORDER BY is_primary DESC, contact_id LIMIT 1);
