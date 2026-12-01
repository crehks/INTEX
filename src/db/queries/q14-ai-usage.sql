-- From the IS 402 query set (db/srca_queries.sql, retired 2026-12-01). This file is now the only copy.
-- Q14. AI usage by month. Cost = tokens x the current price list (kept in the app, not in the database).
SELECT date_trunc('month', created_at) AS month, purpose, status, COUNT(*) AS runs,
       SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens
FROM ai_run GROUP BY 1, 2, 3 ORDER BY 1, 2;
