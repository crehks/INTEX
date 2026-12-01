-- App query: consent recorded on every pending entry, for the review queue.
SELECT c.entry_id, c.person_name, c.is_minor, c.guardian_name, c.consented_at, c.withdrawn_at
FROM consent c
JOIN field_entry fe ON fe.entry_id = c.entry_id
WHERE fe.review_status = 'pending'
ORDER BY c.entry_id, c.person_name;
