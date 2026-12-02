SELECT photo_id, entry_id, storage_key
FROM photo
WHERE photo_id = $1 AND upload_status = 'uploaded';
