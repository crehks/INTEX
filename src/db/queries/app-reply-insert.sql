-- App query: record a staff reply as sent. email_message_ck4 requires approved_by on a sent
-- staff_reply, and the staff member who sends it is the one who approves it, so both are
-- $4. The row is what clears the inquiry's 5-business-day flag (Q8 looks for a sent
-- staff_reply). Recipient is the contact (email_message_ck3: contact XOR user).
INSERT INTO email_message (kind, inquiry_id, recipient_contact_id, subject, body, status,
                           sent_by_user_id, approved_by, approved_at, sent_at)
VALUES ('staff_reply', $1, $2, $3, $5, 'sent', $4, $4, now(), now())
RETURNING email_id;
