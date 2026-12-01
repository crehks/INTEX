-- From the IS 402 query set (db/srca_queries.sql, retired 2026-12-01). This file is now the only copy.
-- Q16. CRM export (admins only): the export itself is recorded in the audit log.
SELECT a.name, a.is_organization, cs.label AS status, u.display_name AS owner, c.full_name, c.email, c.country_code
FROM crm_account a
JOIN crm_status cs USING (crm_status_id)
JOIN contact c USING (account_id)
LEFT JOIN app_user u ON u.user_id = a.owner_user_id
ORDER BY a.name, c.full_name;
INSERT INTO audit_log (actor_user_id, action, entity_table, entity_id, detail)
VALUES ($1, 'export', 'crm_account', '*', $2);
