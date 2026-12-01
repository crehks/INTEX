-- Copied verbatim from db/srca_queries.sql. Edit both or neither.
-- Q13. AI triage accuracy: staff overrides vs the AI prediction, on reviewed inquiries.
SELECT COUNT(*) AS reviewed,
       ROUND(100.0 * AVG((predicted_type_id = final_type_id)::int), 1) AS type_pct,
       ROUND(100.0 * AVG((predicted_focus_area_id = final_focus_area_id)::int), 1) AS pillar_pct,
       ROUND(100.0 * AVG((predicted_value_tier = final_value_tier)::int), 1) AS value_pct,
       ROUND(100.0 * AVG((predicted_is_spam = final_is_spam)::int), 1) AS spam_pct
FROM ai_triage WHERE final_type_id IS NOT NULL;
