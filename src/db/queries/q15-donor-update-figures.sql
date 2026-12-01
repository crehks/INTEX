-- From the IS 402 query set (db/srca_queries.sql, retired 2026-12-01). This file is now the only copy.
-- Q15. Donor update: every figure with the entry it came from.
SELECT duf.donor_update_id, mt.label AS metric, em.value, fe.entry_date, p.name AS project, fe.entry_id AS source_entry
FROM donor_update_figure duf
JOIN entry_metric em USING (entry_id, metric_type_id)
JOIN field_entry fe USING (entry_id)
JOIN project p USING (project_id)
JOIN metric_type mt USING (metric_type_id)
ORDER BY duf.donor_update_id, fe.entry_date;
