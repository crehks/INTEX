-- App query: save a version. Always a DRAFT: only the publish step sets 'published'.
INSERT INTO content_version (content_id, version_no, title, body, status, created_by)
VALUES ($1, $2, $3, $4, 'draft', $5)
RETURNING version_id;
