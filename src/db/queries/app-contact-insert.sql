-- Inquiry form, first-time sender: the person, as the primary contact of their account.
INSERT INTO contact (account_id, full_name, email, phone, job_title, country_code, region, is_primary, newsletter_opt_in_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8)
RETURNING contact_id;
