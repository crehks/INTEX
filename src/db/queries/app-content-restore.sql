-- App query: bring an archived item back to the main list (it stays off the public site until a draft is published).
UPDATE content_item SET archived_at = NULL WHERE content_id = $1 AND archived_at IS NOT NULL
RETURNING content_id;
