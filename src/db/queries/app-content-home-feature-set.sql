-- Set a story's selected position. The route clears the old slot first when swapping.
UPDATE content_item
SET home_featured_order = $2::smallint
WHERE content_id = $1 AND content_type = 'story'
RETURNING content_id;
