-- App query: permanently delete an ARCHIVED item; its versions go with it (ON DELETE CASCADE).
DELETE FROM content_item WHERE content_id = $1 AND archived_at IS NOT NULL
RETURNING content_id;
