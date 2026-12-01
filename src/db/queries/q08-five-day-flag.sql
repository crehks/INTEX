-- From the IS 402 query set (db/srca_queries.sql, retired 2026-12-01). This file is now the only copy.
-- Q8. Inquiries with no staff reply after 5 business days (Mon-Fri), computed on read.
SELECT i.inquiry_id, c.full_name, i.submitted_at
FROM inquiry i
JOIN contact c USING (contact_id)
WHERE i.closed_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM email_message e
                  WHERE e.inquiry_id = i.inquiry_id AND e.kind = 'staff_reply' AND e.status = 'sent')
  AND (SELECT COUNT(*) FROM generate_series(i.submitted_at::date + 1, CURRENT_DATE, interval '1 day') d
       WHERE EXTRACT(isodow FROM d) < 6) >= 5;
