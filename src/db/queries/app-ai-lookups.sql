-- App query (AI triage): the inquiry types the model may choose from, with each type's default owner.
SELECT inquiry_type_id, code, label, default_owner_user_id
FROM inquiry_type
ORDER BY inquiry_type_id;
