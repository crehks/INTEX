-- Copied verbatim from db/srca_queries.sql. Edit both or neither.
-- Q6. Inquiry form: one contact per email (repeat submitters match case-insensitively), then the inquiry.
INSERT INTO contact (account_id, full_name, email, phone, country_code, is_primary)
VALUES ($1, $2, $3, $4, $5, true)
ON CONFLICT (lower(email)) DO UPDATE SET phone = COALESCE(EXCLUDED.phone, contact.phone)
RETURNING contact_id;
