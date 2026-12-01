-- From the IS 402 query set (db/srca_queries.sql, retired 2026-12-01). This file is now the only copy.
-- Q7. Admin inquiry list with filters (type, status, pillar, owner); NULL parameter = no filter.
SELECT i.inquiry_id, i.submitted_at, c.full_name, a.name AS account, it.label AS type, cs.label AS status,
       u.display_name AS owner,
       (SELECT string_agg(fa.name, ', ' ORDER BY fa.name) FROM inquiry_focus_area ifa
          JOIN focus_area fa USING (focus_area_id) WHERE ifa.inquiry_id = i.inquiry_id) AS pillars
FROM inquiry i
JOIN contact c USING (contact_id)
JOIN crm_account a USING (account_id)
JOIN inquiry_type it USING (inquiry_type_id)
JOIN crm_status cs USING (crm_status_id)
LEFT JOIN app_user u ON u.user_id = a.owner_user_id
WHERE ($1::smallint IS NULL OR i.inquiry_type_id = $1)
  AND ($2::smallint IS NULL OR a.crm_status_id = $2)
  AND ($3::int IS NULL OR a.owner_user_id = $3)
  AND ($4::smallint IS NULL OR EXISTS (SELECT 1 FROM inquiry_focus_area x
                                        WHERE x.inquiry_id = i.inquiry_id AND x.focus_area_id = $4))
ORDER BY i.submitted_at DESC;
