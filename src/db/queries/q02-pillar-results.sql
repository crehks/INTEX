-- From the IS 402 query set (db/srca_queries.sql, retired 2026-12-01). This file is now the only copy.
-- Q2. Results per pillar page (pillar is derived: project -> program -> focus_area).
SELECT fa.name AS pillar, mt.label, SUM(em.value) AS total, MAX(fe.entry_date) AS as_of_date
FROM entry_metric em
JOIN field_entry fe USING (entry_id)
JOIN project p USING (project_id)
JOIN program pr USING (program_id)
JOIN focus_area fa USING (focus_area_id)
JOIN metric_type mt USING (metric_type_id)
WHERE fe.review_status = 'approved' AND mt.aggregation = 'sum'
GROUP BY fa.name, mt.label, fa.sort_order
ORDER BY fa.sort_order, mt.label;
