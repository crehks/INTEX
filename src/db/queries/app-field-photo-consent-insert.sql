INSERT INTO consent (entry_id, person_name, is_minor, guardian_name, consent_scope, consented_at)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING consent_id;
