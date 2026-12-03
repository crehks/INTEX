-- App query (AI triage): save the AI's first reply as a DRAFT email. Nothing is sent: a draft
-- has no sent_at, and the Q8 5-day flag only clears on a sent staff_reply.
INSERT INTO email_message (kind, inquiry_id, recipient_contact_id, subject, body, status, ai_run_id)
VALUES ('staff_reply', $1, $2, $3, $4, 'draft', $5)
RETURNING email_id;
