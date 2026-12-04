-- App query: one content item (by id) with the project / story entry it points at.
SELECT ci.content_id, ci.slug, ci.content_type, ci.archived_at, ci.project_id, p.name AS project, ci.home_featured_order,
       ci.entry_id, fe.review_status AS entry_status, fe.entry_date
FROM content_item ci
LEFT JOIN project p ON p.project_id = ci.project_id
LEFT JOIN field_entry fe ON fe.entry_id = ci.entry_id
WHERE ci.content_id = $1;
