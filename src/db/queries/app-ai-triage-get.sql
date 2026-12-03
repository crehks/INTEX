-- App query (AI triage): the saved suggestion for one inquiry, with names for display.
SELECT t.inquiry_id, t.ai_run_id, t.predicted_type_id, it.label AS predicted_type,
       t.predicted_focus_area_id, fa.name AS predicted_focus_area,
       t.predicted_value_tier, t.predicted_is_spam,
       t.suggested_owner_user_id, so.display_name AS suggested_owner,
       t.final_type_id, t.final_focus_area_id, t.final_value_tier, t.final_is_spam, t.final_owner_user_id,
       t.reviewed_by, rb.display_name AS reviewed_by_name, t.reviewed_at, r.created_at AS suggested_at
FROM ai_triage t
JOIN ai_run r ON r.ai_run_id = t.ai_run_id
JOIN inquiry_type it ON it.inquiry_type_id = t.predicted_type_id
JOIN focus_area fa ON fa.focus_area_id = t.predicted_focus_area_id
LEFT JOIN app_user so ON so.user_id = t.suggested_owner_user_id
LEFT JOIN app_user rb ON rb.user_id = t.reviewed_by
WHERE t.inquiry_id = $1;
