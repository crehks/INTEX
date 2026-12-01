-- Copied verbatim from db/srca_queries.sql. Edit both or neither.
-- Q11. Approve an entry (reviewer cannot be the recorder: enforced by a CHECK), and log it.
UPDATE field_entry SET review_status = 'approved', reviewed_by = $2, reviewed_at = now()
WHERE entry_id = $1 AND review_status = 'pending';
INSERT INTO audit_log (actor_user_id, action, entity_table, entity_id, detail)
VALUES ($2, 'approve', 'field_entry', $1::text, 'Approved entry');
