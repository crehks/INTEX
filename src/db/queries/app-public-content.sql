-- App query: what the PUBLIC site may show: the published version of each item, minus
-- blocks (page fragments, not pages), and minus any story whose entry is not approved,
-- has no story/both consent, or has ANY consent withdrawn. Q5 alone would still list a
-- published story after its consent is withdrawn, so public pages use this query.
SELECT ci.slug, ci.content_type, cv.title, cv.body, cv.published_at
FROM content_item ci
JOIN content_version cv ON cv.content_id = ci.content_id AND cv.status = 'published'
WHERE ci.content_type <> 'block'
  AND (ci.content_type <> 'story'
       OR (EXISTS (SELECT 1 FROM field_entry fe WHERE fe.entry_id = ci.entry_id AND fe.review_status = 'approved')
           AND EXISTS (SELECT 1 FROM consent c WHERE c.entry_id = ci.entry_id AND c.consent_scope IN ('story', 'both'))
           AND NOT EXISTS (SELECT 1 FROM consent c WHERE c.entry_id = ci.entry_id AND c.withdrawn_at IS NOT NULL)))
ORDER BY cv.published_at DESC;
