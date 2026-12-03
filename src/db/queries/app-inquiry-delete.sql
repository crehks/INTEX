-- App query: delete one inquiry. Its focus areas, support types and AI suggestion go with it (ON DELETE CASCADE).
DELETE FROM inquiry WHERE inquiry_id = $1
RETURNING inquiry_id;
