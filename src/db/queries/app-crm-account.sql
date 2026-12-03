-- App query: one CRM account for /admin/crm/:id (country comes from its primary contact, shown on the page).
SELECT a.account_id, a.name, a.is_organization, a.account_type_id, it.label AS type,
       a.crm_status_id, cs.label AS status, a.owner_user_id, u.display_name AS owner, a.created_at
FROM crm_account a
JOIN inquiry_type it ON it.inquiry_type_id = a.account_type_id
JOIN crm_status cs ON cs.crm_status_id = a.crm_status_id
LEFT JOIN app_user u ON u.user_id = a.owner_user_id
WHERE a.account_id = $1;
