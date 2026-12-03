-- App query: close an open inquiry. No row back = already closed, or no such inquiry.
UPDATE inquiry SET closed_at = now(), closed_by = $2
WHERE inquiry_id = $1 AND closed_at IS NULL
RETURNING inquiry_id;
