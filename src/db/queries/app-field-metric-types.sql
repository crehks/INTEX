-- App query: metric types (label, unit, sum or latest) for the field form and validation.
SELECT metric_type_id, code, label, unit, aggregation
FROM metric_type
ORDER BY metric_type_id;
