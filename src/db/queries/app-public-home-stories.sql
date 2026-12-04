-- Homepage story carousel: same story, entry, consent, and photo eligibility checks
-- as the public updates and field-photo routes. Manual curation takes precedence;
-- with no selected positions the newest eligible stories are shown.
WITH eligible AS (
  SELECT ci.slug, ci.content_id, ci.home_featured_order, cv.title, cv.body, cv.published_at,
         fe.entry_date, pr.name AS project, p.photo_id, p.alt_text
  FROM content_item ci
  JOIN content_version cv ON cv.content_id = ci.content_id AND cv.status = 'published'
  JOIN field_entry fe ON fe.entry_id = ci.entry_id AND fe.review_status = 'approved'
  LEFT JOIN project pr ON pr.project_id = COALESCE(ci.project_id, fe.project_id)
  JOIN photo p ON p.entry_id = fe.entry_id AND p.upload_status = 'uploaded'
  WHERE ci.content_type = 'story'
    AND EXISTS (SELECT 1 FROM consent c WHERE c.entry_id = fe.entry_id AND c.consent_scope IN ('story', 'both'))
    AND NOT EXISTS (SELECT 1 FROM consent c WHERE c.entry_id = fe.entry_id AND c.withdrawn_at IS NOT NULL)
    AND p.storage_key = 'field-photos/' || p.entry_id::text || '.jpg'
    AND EXISTS (
      SELECT 1 FROM photo_consent pc JOIN consent c USING (consent_id)
      WHERE pc.photo_id = p.photo_id AND c.entry_id = p.entry_id
        AND c.consent_scope IN ('photo', 'both') AND c.withdrawn_at IS NULL
        AND (NOT c.is_minor OR trim(c.guardian_name) <> '')
    )
    AND NOT EXISTS (
      SELECT 1 FROM photo_consent pc JOIN consent c USING (consent_id)
      WHERE pc.photo_id = p.photo_id
        AND (c.entry_id <> p.entry_id OR c.consent_scope = 'story' OR c.withdrawn_at IS NOT NULL
          OR (c.is_minor AND trim(c.guardian_name) = '')
          OR EXISTS (
            SELECT 1 FROM consent w
            WHERE w.entry_id = p.entry_id AND lower(trim(w.person_name)) = lower(trim(c.person_name))
              AND w.consent_scope IN ('photo', 'both') AND w.withdrawn_at IS NOT NULL
          ))
    )
), curated AS (
  -- Only an eligible selected story should suppress the automatic newest-stories fallback.
  SELECT EXISTS (SELECT 1 FROM eligible WHERE home_featured_order IS NOT NULL) AS has_selection
)
SELECT eligible.*
FROM eligible CROSS JOIN curated
WHERE NOT curated.has_selection OR eligible.home_featured_order IS NOT NULL
ORDER BY eligible.home_featured_order ASC NULLS LAST, eligible.published_at DESC, eligible.content_id DESC
LIMIT 3;
