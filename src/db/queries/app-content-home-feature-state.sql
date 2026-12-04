-- Current and conflicting carousel slot for a story, before swapping positions.
SELECT current.home_featured_order,
       target.content_id AS target_content_id,
       target.home_featured_order AS target_featured_order
FROM content_item current
LEFT JOIN content_item target
  ON target.content_type = 'story' AND target.home_featured_order = $2::smallint
 AND target.content_id <> current.content_id
WHERE current.content_id = $1 AND current.content_type = 'story'
FOR UPDATE OF current;
