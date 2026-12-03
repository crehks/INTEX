-- App query: set (or clear, with NULL) an account's owner. No row back = no such account.
UPDATE crm_account SET owner_user_id = $2 WHERE account_id = $1
RETURNING account_id;
