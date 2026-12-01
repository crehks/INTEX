-- App query (not one of the IS 402 Q1-Q16): projects a field worker can record against.
-- Only active projects; planned, paused and completed ones have nothing to visit.
SELECT project_id, name
FROM project
WHERE status = 'active'
ORDER BY name;
