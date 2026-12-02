-- App query: replies staff logged as sent for one inquiry, newest first.
SELECT e.email_id, e.subject, e.body, e.sent_at, u.display_name AS sent_by
FROM email_message e
LEFT JOIN app_user u ON u.user_id = e.sent_by_user_id
WHERE e.inquiry_id = $1 AND e.kind = 'staff_reply' AND e.status = 'sent'
ORDER BY e.sent_at DESC, e.email_id DESC;
