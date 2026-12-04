-- Free a story position before moving its current occupant into the slot.
UPDATE content_item
SET home_featured_order = NULL
WHERE content_id = $1 AND content_type = 'story'
RETURNING content_id;
