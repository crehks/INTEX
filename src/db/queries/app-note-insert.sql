-- App query: add a staff note to an account, tied to the inquiry it was written from.
INSERT INTO crm_note (account_id, inquiry_id, author_user_id, body)
VALUES ($1, $2, $3, $4)
RETURNING note_id;
