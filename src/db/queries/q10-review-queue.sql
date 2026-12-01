-- From the IS 402 query set (db/srca_queries.sql, retired 2026-12-01). This file is now the only copy.
-- Q10. Review queue: pending entries (including entries edited after an earlier review), oldest first.
--      2026-12-01: added note, GPS and the recorder's user_id (the review page needs them,
--      and recorded_by_id lets it tell a reviewer "you recorded this one").
SELECT fe.entry_id, fe.entry_date, p.name AS project, et.label AS type, u.display_name AS recorded_by,
       fe.recorded_by AS recorded_by_id, fe.note, fe.latitude, fe.longitude,
       fe.review_status, fe.recorded_at, fe.synced_at
FROM field_entry fe
JOIN project p USING (project_id)
JOIN entry_type et USING (entry_type_id)
JOIN app_user u ON u.user_id = fe.recorded_by
WHERE fe.review_status = 'pending'
ORDER BY fe.recorded_at;
