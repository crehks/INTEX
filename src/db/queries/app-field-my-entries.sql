-- App query: the signed-in field worker's 10 most recent entries and their review status,
-- so they can see what arrived, what was approved and why something was returned.
SELECT fe.entry_id, fe.entry_date, p.name AS project, et.label AS type,
       fe.review_status, fe.review_note, fe.synced_at
FROM field_entry fe
JOIN project p ON p.project_id = fe.project_id
JOIN entry_type et ON et.entry_type_id = fe.entry_type_id
WHERE fe.recorded_by = $1
ORDER BY fe.recorded_at DESC
LIMIT 10;
