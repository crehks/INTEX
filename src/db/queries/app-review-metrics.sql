-- App query: metric values of every pending entry, for the review queue (grouped by entry in JS).
SELECT em.entry_id, mt.label, mt.unit, em.value
FROM entry_metric em
JOIN field_entry fe ON fe.entry_id = em.entry_id
JOIN metric_type mt ON mt.metric_type_id = em.metric_type_id
WHERE fe.review_status = 'pending'
ORDER BY em.entry_id, mt.metric_type_id;
