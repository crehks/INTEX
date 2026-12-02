-- Keep the entry version and its photo consistent across simultaneous syncs.
SELECT recorded_by, review_status
FROM field_entry
WHERE entry_id = $1
FOR UPDATE;
