-- App query: does a slug already exist? (so the form can say so instead of failing on the UNIQUE).
SELECT content_id FROM content_item WHERE slug = $1;
