-- App query, inside the Q9 transaction: one metric value of the entry.
INSERT INTO entry_metric (entry_id, metric_type_id, value)
VALUES ($1, $2, $3);
