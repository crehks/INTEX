-- App query: take an item off the public site (the live version becomes archived).
UPDATE content_version SET status = 'archived'
WHERE content_id = $1 AND status = 'published'
RETURNING version_id;
