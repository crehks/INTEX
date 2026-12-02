-- Every linked person needs photo consent belonging to this entry. A withdrawal
-- recorded for that person on this entry also blocks publication.
SELECT p.photo_id, p.entry_id, p.storage_key, p.alt_text
FROM photo p
JOIN field_entry e USING (entry_id)
WHERE ($1::uuid IS NULL OR p.photo_id = $1)
  AND e.review_status = 'approved' AND p.upload_status = 'uploaded'
  AND p.storage_key = 'field-photos/' || p.entry_id::text || '.jpg'
  AND EXISTS (SELECT 1 FROM photo_consent pc WHERE pc.photo_id = p.photo_id)
  AND NOT EXISTS (
    SELECT 1
    FROM photo_consent pc JOIN consent c USING (consent_id)
    WHERE pc.photo_id = p.photo_id
      AND (c.entry_id <> p.entry_id OR c.consent_scope = 'story'
           OR c.withdrawn_at IS NOT NULL OR (c.is_minor AND trim(c.guardian_name) = '')
           OR EXISTS (
             SELECT 1 FROM consent w
             WHERE w.entry_id = p.entry_id AND lower(trim(w.person_name)) = lower(trim(c.person_name))
               AND w.consent_scope IN ('photo', 'both') AND w.withdrawn_at IS NOT NULL
           ))
  );
