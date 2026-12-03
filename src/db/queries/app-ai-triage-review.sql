-- App query (AI triage): record what the staff member decided. The predicted_* columns are never
-- touched, so accuracy (Q13) compares the AI's guess with the person's final answer.
UPDATE ai_triage
SET final_type_id = $2, final_focus_area_id = $3, final_value_tier = $4, final_is_spam = $5,
    final_owner_user_id = $6, reviewed_by = $7, reviewed_at = now()
WHERE inquiry_id = $1
RETURNING inquiry_id;
