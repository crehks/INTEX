-- App query: Lite CRM account list, one row per crm_account. Filters in order: type, status, owner, focus area
-- (NULL = any). A focus area matches when any inquiry from the account chose it. inquiry_ids lets the page mark the
-- 5-business-day "no reply" flag from the same Q8 result the Inquiries page uses.
SELECT a.account_id, a.name, a.is_organization, it.label AS type, cs.label AS status, u.display_name AS owner,
       pc.full_name AS primary_contact, pc.email AS primary_email,
       (SELECT string_agg(DISTINCT fa.name, ', ' ORDER BY fa.name)
          FROM inquiry i JOIN contact c ON c.contact_id = i.contact_id
          JOIN inquiry_focus_area x ON x.inquiry_id = i.inquiry_id
          JOIN focus_area fa ON fa.focus_area_id = x.focus_area_id
         WHERE c.account_id = a.account_id) AS pillars,
       ARRAY(SELECT i.inquiry_id FROM inquiry i JOIN contact c ON c.contact_id = i.contact_id
              WHERE c.account_id = a.account_id ORDER BY i.inquiry_id) AS inquiry_ids,
       GREATEST(a.created_at,
                (SELECT max(i.submitted_at) FROM inquiry i JOIN contact c ON c.contact_id = i.contact_id WHERE c.account_id = a.account_id),
                (SELECT max(n.created_at) FROM crm_note n WHERE n.account_id = a.account_id),
                (SELECT max(e.created_at) FROM email_message e JOIN inquiry i ON i.inquiry_id = e.inquiry_id
                   JOIN contact c ON c.contact_id = i.contact_id WHERE c.account_id = a.account_id)) AS last_activity
FROM crm_account a
JOIN inquiry_type it ON it.inquiry_type_id = a.account_type_id
JOIN crm_status cs ON cs.crm_status_id = a.crm_status_id
LEFT JOIN app_user u ON u.user_id = a.owner_user_id
LEFT JOIN LATERAL (SELECT c.full_name, c.email FROM contact c WHERE c.account_id = a.account_id
                    ORDER BY c.is_primary DESC, c.contact_id LIMIT 1) pc ON true
WHERE ($1::smallint IS NULL OR a.account_type_id = $1)
  AND ($2::smallint IS NULL OR a.crm_status_id = $2)
  AND ($3::int IS NULL OR a.owner_user_id = $3)
  AND ($4::smallint IS NULL OR EXISTS (SELECT 1 FROM inquiry i JOIN contact c ON c.contact_id = i.contact_id
                                         JOIN inquiry_focus_area x ON x.inquiry_id = i.inquiry_id
                                        WHERE c.account_id = a.account_id AND x.focus_area_id = $4))
ORDER BY last_activity DESC, a.account_id DESC;
