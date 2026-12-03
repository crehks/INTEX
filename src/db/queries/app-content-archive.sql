-- App query: move an item to the archive (the caller takes its live version off the public site in the same transaction).
UPDATE content_item SET archived_at = now() WHERE content_id = $1 AND archived_at IS NULL
RETURNING content_id;
