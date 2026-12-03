-- App query (AI triage): save the model's suggestion. One row per inquiry (primary key), so a
-- second run for the same inquiry fails and the page says a suggestion already exists.
INSERT INTO ai_triage (inquiry_id, ai_run_id, predicted_type_id, predicted_focus_area_id,
                       predicted_value_tier, predicted_is_spam, suggested_owner_user_id)
VALUES ($1, $2, $3, $4, $5, $6, $7);
