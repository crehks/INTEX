-- App query: new content item. content_item_ck2/ck3 require entry_id for a story and
-- project_id for a business profile; the form checks first, the CHECKs are the backstop.
INSERT INTO content_item (content_type, slug, project_id, entry_id)
VALUES ($1, $2, $3, $4)
RETURNING content_id;
