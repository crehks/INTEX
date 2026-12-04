-- App query: every content item with its NEWEST version (draft, published or archived) and
-- the version number that is live, for /admin/updates.
SELECT ci.content_id, ci.slug, ci.content_type, ci.created_at, ci.archived_at, ci.home_featured_order,
       latest.version_no, latest.title, latest.status AS latest_status, latest.created_at AS latest_at,
       pub.version_no AS live_version, pub.published_at
FROM content_item ci
JOIN content_version latest ON latest.content_id = ci.content_id
 AND latest.version_no = (SELECT MAX(v.version_no) FROM content_version v WHERE v.content_id = ci.content_id)
LEFT JOIN content_version pub ON pub.content_id = ci.content_id AND pub.status = 'published'
ORDER BY latest.created_at DESC, ci.content_id DESC;
