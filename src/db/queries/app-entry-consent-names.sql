-- App query, inside the Q9 transaction: people who already gave consent on this entry,
-- so a re-sent or edited entry adds only new people. Consent rows are never deleted;
-- withdrawal is Q12.
SELECT person_name
FROM consent
WHERE entry_id = $1;
