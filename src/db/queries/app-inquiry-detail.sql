-- App query: one inquiry with its contact and CRM account, for /admin/inquiries/:id.
-- giving_range is optional (only donors choose one); the owner may be unassigned.
SELECT i.inquiry_id, i.submitted_at, i.message, i.source_page, i.university_program,
       i.closed_at, i.closed_by, cb.display_name AS closed_by_name,
       it.label AS type, gr.label AS giving_range,
       c.contact_id, c.full_name, c.email, c.phone, c.job_title, c.country_code, c.region,
       a.account_id, a.name AS account, a.is_organization, a.crm_status_id, cs.label AS status,
       a.owner_user_id, u.display_name AS owner
FROM inquiry i
JOIN contact c ON c.contact_id = i.contact_id
JOIN crm_account a ON a.account_id = c.account_id
JOIN inquiry_type it ON it.inquiry_type_id = i.inquiry_type_id
JOIN crm_status cs ON cs.crm_status_id = a.crm_status_id
LEFT JOIN giving_range gr ON gr.giving_range_id = i.giving_range_id
LEFT JOIN app_user u ON u.user_id = a.owner_user_id
LEFT JOIN app_user cb ON cb.user_id = i.closed_by
WHERE i.inquiry_id = $1;
