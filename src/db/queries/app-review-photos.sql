SELECT p.photo_id, p.entry_id, p.storage_key, p.alt_text
FROM photo p
JOIN field_entry e USING (entry_id)
WHERE e.review_status = 'pending' AND p.upload_status = 'uploaded'
  AND p.storage_key LIKE 'field-photos/%'
ORDER BY p.created_at;
