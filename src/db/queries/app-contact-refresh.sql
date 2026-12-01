-- Inquiry form, repeat sender: keep their newest phone number and newsletter choice.
-- A blank phone on the new form never erases the one we have.
UPDATE contact
SET phone = COALESCE($2, phone),
    newsletter_opt_in_at = COALESCE(newsletter_opt_in_at, $3)
WHERE contact_id = $1;
