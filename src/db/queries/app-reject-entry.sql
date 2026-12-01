-- App query: return (reject) a pending entry with the reviewer's note, and log it.
-- Same one-statement shape as Q11: the audit row is written only from the row the UPDATE
-- actually changed, so a missing or already-reviewed entry logs nothing and returns no row.
-- The reviewer-is-not-the-recorder CHECK (field_entry_ck2) applies to returns too.
WITH upd AS (
  UPDATE field_entry SET review_status = 'rejected', reviewed_by = $2, reviewed_at = now(), review_note = $3
  WHERE entry_id = $1 AND review_status = 'pending'
  RETURNING entry_id, reviewed_by),
logged AS (
  INSERT INTO audit_log (actor_user_id, action, entity_table, entity_id, detail)
  SELECT reviewed_by, 'reject', 'field_entry', entry_id::text, 'Returned entry' FROM upd)
SELECT entry_id FROM upd;
