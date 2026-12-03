-- App query: keep the account's notes when an inquiry is deleted; they just stop pointing at it.
UPDATE crm_note SET inquiry_id = NULL WHERE inquiry_id = $1;
