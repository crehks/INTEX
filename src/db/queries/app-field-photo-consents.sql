SELECT consent_id, person_name, consent_scope, is_minor, guardian_name, withdrawn_at
FROM consent
WHERE entry_id = $1;
