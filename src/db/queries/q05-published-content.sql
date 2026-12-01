-- From the IS 402 query set (db/srca_queries.sql, retired 2026-12-01). This file is now the only copy.
-- Q5. Newest published version of every public page, story and business profile.
SELECT ci.slug, ci.content_type, cv.title, cv.body, cv.published_at
FROM content_item ci
JOIN content_version cv ON cv.content_id = ci.content_id AND cv.status = 'published';
