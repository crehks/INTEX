-- App query (AI triage): model calls actually made in the last 24 hours. This is the spend cap.
SELECT COUNT(*)::int AS calls
FROM ai_run
WHERE created_at > now() - interval '24 hours' AND status IN ('ok', 'failed');
