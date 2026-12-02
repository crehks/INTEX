-- App query: one public item by slug, same visibility rules as app-public-content.
SELECT ci.slug, ci.content_type, cv.title, cv.body, cv.published_at
FROM content_item ci
JOIN content_version cv ON cv.content_id = ci.content_id AND cv.status = 'published'
WHERE ci.slug = $1
  AND ci.content_type <> 'block'
  AND (ci.content_type <> 'story'
       OR (EXISTS (SELECT 1 FROM field_entry fe WHERE fe.entry_id = ci.entry_id AND fe.review_status = 'approved')
           AND EXISTS (SELECT 1 FROM consent c WHERE c.entry_id = ci.entry_id AND c.consent_scope IN ('story', 'both'))
           AND NOT EXISTS (SELECT 1 FROM consent c WHERE c.entry_id = ci.entry_id AND c.withdrawn_at IS NOT NULL)));
