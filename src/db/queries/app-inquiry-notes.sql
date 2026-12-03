-- App query: staff notes on an inquiry's CRM account, newest first. A note added from an
-- inquiry page carries that inquiry's id, so the page can say which notes are about this one.
SELECT n.note_id, n.inquiry_id, n.body, n.created_at, u.display_name AS author
FROM crm_note n
JOIN app_user u ON u.user_id = n.author_user_id
WHERE n.account_id = $1
ORDER BY n.created_at DESC, n.note_id DESC;
