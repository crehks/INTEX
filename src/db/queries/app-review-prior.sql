-- App query: for each entry in the review queue, its most recent earlier review
-- (approve or reject) from the audit trail. A pending entry that has one was edited
-- by the field worker after that review (Q9 sends a newer edit back to pending), so the
-- review page can say so. Needs the column-level SELECT grant in db/app-role.sql.
SELECT DISTINCT ON (a.entity_id) a.entity_id, a.action, a.occurred_at
FROM audit_log a
JOIN field_entry fe ON a.entity_id = fe.entry_id::text
WHERE a.entity_table = 'field_entry' AND a.action IN ('approve', 'reject') AND fe.review_status = 'pending'
ORDER BY a.entity_id, a.occurred_at DESC;
