-- Inquiry form: the message itself. consent_to_contact must be true (CHECK inquiry_ck1);
-- the form refuses to send without the box ticked. Spam already caught by the honeypot
-- never reaches here, so a saved inquiry starts as 'clean' (AI triage may re-flag it).
INSERT INTO inquiry (contact_id, inquiry_type_id, giving_range_id, university_program, message, source_page, consent_to_contact, spam_status, ip_hash)
VALUES ($1, $2, $3, $4, $5, $6, true, 'clean', $7)
RETURNING inquiry_id;
