-- From the IS 402 query set (db/srca_queries.sql, retired 2026-12-01). This file is now the only copy.
-- Q1. Headline results for the Home page: approved entries + baseline, with an as-of date.
--     'sum' metrics add up; 'latest' metrics (employees, ...) take each project's newest approved value.
--     A baseline is the whole-organization figure and an entry covers one project, so an entry can raise a latest figure but never replace the baseline with one project's smaller number.
WITH approved AS (
  SELECT em.metric_type_id, em.value, fe.entry_date, fe.project_id
  FROM entry_metric em JOIN field_entry fe USING (entry_id)
  WHERE fe.review_status = 'approved'),
summed AS (
  SELECT metric_type_id, SUM(value) AS v, MAX(entry_date) AS as_of FROM approved GROUP BY metric_type_id),
newest AS (
  SELECT DISTINCT ON (metric_type_id, project_id) metric_type_id, value, entry_date
  FROM approved ORDER BY metric_type_id, project_id, entry_date DESC),
latest AS (
  SELECT metric_type_id, SUM(value) AS v, MAX(entry_date) AS as_of FROM newest GROUP BY metric_type_id),
base AS (
  SELECT metric_type_id, SUM(value) AS v, MAX(as_of_date) AS as_of FROM result_baseline GROUP BY metric_type_id)
SELECT mt.headline_label, mt.unit,
       CASE mt.aggregation WHEN 'sum' THEN COALESCE(s.v, 0) + COALESCE(b.v, 0) ELSE GREATEST(l.v, b.v) END AS value,
       GREATEST(s.as_of, l.as_of, b.as_of) AS as_of_date
FROM metric_type mt
LEFT JOIN summed s USING (metric_type_id)
LEFT JOIN latest l USING (metric_type_id)
LEFT JOIN base b USING (metric_type_id)
WHERE mt.headline_sort IS NOT NULL
ORDER BY mt.headline_sort;
