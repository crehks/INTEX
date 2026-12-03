-- App query: one of the signed-in worker's own entries with its review status, so a returned entry can be opened for a fix
-- on a phone that no longer holds its local copy. No row = not theirs or not found.
SELECT entry_id, project_id, entry_type_id, entry_date, latitude, longitude, note, review_status, review_note
FROM field_entry
WHERE entry_id = $1 AND recorded_by = $2;
