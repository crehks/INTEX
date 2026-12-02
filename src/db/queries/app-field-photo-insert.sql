INSERT INTO photo (entry_id, storage_key, alt_text, upload_status, is_featured)
VALUES ($1, $2, 'Photo from a field visit', 'uploaded', false)
RETURNING photo_id;
