-- From the IS 402 query set (db/srca_queries.sql, retired 2026-12-01). This file is now the only copy.
-- Q4. Photos that may be shown publicly: approved entry, fully uploaded, at least one consent, none withdrawn.
SELECT ph.photo_id, ph.storage_key, ph.alt_text, ph.caption, fe.project_id
FROM photo ph
JOIN field_entry fe USING (entry_id)
WHERE fe.review_status = 'approved' AND ph.upload_status = 'uploaded'
  AND EXISTS (SELECT 1 FROM photo_consent pc WHERE pc.photo_id = ph.photo_id)
  AND NOT EXISTS (SELECT 1 FROM photo_consent pc JOIN consent c USING (consent_id)
                  WHERE pc.photo_id = ph.photo_id AND c.withdrawn_at IS NOT NULL);
