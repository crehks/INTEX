-- From the IS 402 query set (db/srca_queries.sql, retired 2026-12-01). This file is now the only copy.
-- Q12. Withdraw consent: the photo drops out of Q4 immediately.
UPDATE consent SET withdrawn_at = now(), withdrawn_by = $2, withdrawal_note = $3
WHERE consent_id = $1 AND withdrawn_at IS NULL;
