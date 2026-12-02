-- App query: one audit_log row. Runs in the same transaction as the change it records.
INSERT INTO audit_log (actor_user_id, action, entity_table, entity_id, detail)
VALUES ($1, $2, $3, $4, $5);
