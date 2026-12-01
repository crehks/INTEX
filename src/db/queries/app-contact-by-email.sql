-- Inquiry form: is this sender already a contact? Repeat submitters are matched to one
-- contact by email, ignoring capital letters (brief). Uses the lower(email) unique index.
SELECT contact_id, account_id
FROM contact
WHERE lower(email) = lower($1);
