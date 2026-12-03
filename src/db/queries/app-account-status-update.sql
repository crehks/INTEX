-- App query: set an account's CRM status. No row back = the account does not exist.
UPDATE crm_account SET crm_status_id = $2 WHERE account_id = $1
RETURNING account_id;
