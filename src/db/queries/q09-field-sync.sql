-- From the IS 402 query set (db/srca_queries.sql, retired 2026-12-01). This file is now the only copy.
-- Q9. Field app sync, newer wins. A retried upload (same client UUID, same recorded_at) changes nothing.
-- A later edit of the same entry replaces the stored version and goes back to 'pending' so a reviewer sees it.
-- The app also replaces that entry's entry_metric rows in the same transaction.
INSERT INTO field_entry (entry_id, project_id, entry_type_id, entry_date, recorded_by, device_id, latitude, longitude,
                         note, review_status, recorded_at, synced_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending', $10, now())
ON CONFLICT (entry_id) DO UPDATE
SET project_id = EXCLUDED.project_id, entry_type_id = EXCLUDED.entry_type_id, entry_date = EXCLUDED.entry_date,
    device_id = EXCLUDED.device_id, latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude, note = EXCLUDED.note,
    recorded_at = EXCLUDED.recorded_at, synced_at = now(),
    review_status = 'pending', reviewed_by = NULL, reviewed_at = NULL, review_note = NULL
WHERE EXCLUDED.recorded_at > field_entry.recorded_at;
