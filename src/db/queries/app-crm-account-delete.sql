-- App query: delete one account. Its notes go with it (schema: crm_note ON DELETE CASCADE).
DELETE FROM crm_account WHERE account_id = $1
RETURNING account_id;
