-- App query: the numbers saved on one entry, to refill the edit form.
SELECT metric_type_id, value
FROM entry_metric
WHERE entry_id = $1
ORDER BY metric_type_id;
