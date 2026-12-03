-- App query (AI triage): the newest AI draft for an inquiry, to pre-fill the reply form.
SELECT email_id, subject, body, created_at
FROM email_message
WHERE inquiry_id = $1 AND kind = 'staff_reply' AND status = 'draft' AND ai_run_id IS NOT NULL
ORDER BY created_at DESC, email_id DESC
LIMIT 1;
