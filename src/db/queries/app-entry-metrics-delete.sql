-- App query, run inside the Q9 transaction only when Q9 changed the entry: clear the
-- entry's metrics so the newer version's metrics replace them (newer wins).
DELETE FROM entry_metric
WHERE entry_id = $1;
