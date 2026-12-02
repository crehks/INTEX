-- App query: the next version number for an item (inside a transaction with the insert).
SELECT COALESCE(MAX(version_no), 0) + 1 AS next_no FROM content_version WHERE content_id = $1;
