-- App query (AI triage): log one model call (cost = tokens x the current price list, kept in the app).
-- status: ok = a usable answer, failed = a call that errored or gave an unusable answer,
-- fallback = no call made (daily limit reached).
INSERT INTO ai_run (model_name, purpose, prompt_version, status, input_tokens, output_tokens)
VALUES ($1, 'triage', $2, $3, $4, $5)
RETURNING ai_run_id;
