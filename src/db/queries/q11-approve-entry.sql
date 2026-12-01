-- From the IS 402 query set (db/srca_queries.sql, retired 2026-12-01). This file is now the only copy.
-- Q11. Approve an entry (reviewer cannot be the recorder: enforced by a CHECK), and log it.
--      One statement: the audit row is written only from the rows the UPDATE actually changed,
--      so an entry that is missing or no longer pending logs nothing and returns no row.
--      The final SELECT reads from upd (not RETURNING on audit_log), so the app role needs
--      INSERT on audit_log but never SELECT: the app can write the audit trail but not read it.
WITH upd AS (
  UPDATE field_entry SET review_status = 'approved', reviewed_by = $2, reviewed_at = now()
  WHERE entry_id = $1 AND review_status = 'pending'
  RETURNING entry_id, reviewed_by),
logged AS (
  INSERT INTO audit_log (actor_user_id, action, entity_table, entity_id, detail)
  SELECT reviewed_by, 'approve', 'field_entry', entry_id::text, 'Approved entry' FROM upd)
SELECT entry_id FROM upd;
