-- App query: every contact on an account, primary first.
SELECT c.contact_id, c.full_name, c.email, c.phone, c.job_title, c.country_code, k.name AS country, c.is_primary, c.created_at
FROM contact c
JOIN country k ON k.country_code = c.country_code
WHERE c.account_id = $1
ORDER BY c.is_primary DESC, c.contact_id;
