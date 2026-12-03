-- App query: add an extra (non-primary) contact to an account. Country defaults to the account's primary
-- contact's country (Solomon Islands if there is none). The unique lower(email) index rejects a repeat.
INSERT INTO contact (account_id, full_name, email, phone, job_title, country_code, is_primary)
VALUES ($1, $2, $3, $4, $5,
        COALESCE((SELECT country_code FROM contact WHERE account_id = $1 ORDER BY is_primary DESC, contact_id LIMIT 1), 'SB'),
        false)
RETURNING contact_id;
