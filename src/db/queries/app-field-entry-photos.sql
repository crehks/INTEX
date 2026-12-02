SELECT photo_id, storage_key
FROM photo
WHERE entry_id = $1;
