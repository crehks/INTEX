-- App query (not one of the IS 402 Q1-Q16): dashboard count of field entries approved
-- in the current calendar month. "This month" is Honiara time (UTC+11, where SR&C's
-- reviewers work), not the server's UTC clock, so an approval on the morning of the 1st
-- in Honiara counts toward the new month.
SELECT count(*)::int AS approved
FROM field_entry
WHERE review_status = 'approved'
  AND reviewed_at >= date_trunc('month', now() AT TIME ZONE 'Pacific/Guadalcanal') AT TIME ZONE 'Pacific/Guadalcanal';
