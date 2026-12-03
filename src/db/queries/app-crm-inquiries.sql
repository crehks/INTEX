-- App query: every inquiry from an account's contacts, newest first.
SELECT i.inquiry_id, i.submitted_at, i.closed_at, it.label AS type, c.full_name, left(i.message, 140) AS preview
FROM inquiry i
JOIN contact c ON c.contact_id = i.contact_id
JOIN inquiry_type it ON it.inquiry_type_id = i.inquiry_type_id
WHERE c.account_id = $1
ORDER BY i.submitted_at DESC, i.inquiry_id DESC;
