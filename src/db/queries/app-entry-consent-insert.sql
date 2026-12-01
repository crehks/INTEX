-- App query, inside the Q9 transaction: consent for one person shown in a story.
-- consented_at is when the field worker recorded it on the phone, not when it synced.
INSERT INTO consent (entry_id, person_name, is_minor, guardian_name, consent_scope, consented_at)
VALUES ($1, $2, $3, $4, 'story', $5);
