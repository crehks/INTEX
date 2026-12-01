-- From the IS 402 query set (db/srca_queries.sql, retired 2026-12-01). This file is now the only copy.
-- Q6. Inquiry form: one contact per email (repeat submitters match case-insensitively), then the inquiry.
INSERT INTO contact (account_id, full_name, email, phone, country_code, is_primary)
VALUES ($1, $2, $3, $4, $5, true)
ON CONFLICT (lower(email)) DO UPDATE SET phone = COALESCE(EXCLUDED.phone, contact.phone)
RETURNING contact_id;
