-- App query: publish a DRAFT version of an item. No row back = not a draft of this item.
UPDATE content_version SET status = 'published', published_by = $3, published_at = now()
WHERE version_id = $1 AND content_id = $2 AND status = 'draft'
RETURNING version_id;
