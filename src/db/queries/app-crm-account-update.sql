-- App query: edit an account's name, organization flag and type. No row back = no such account.
UPDATE crm_account SET name = $2, is_organization = $3, account_type_id = $4
WHERE account_id = $1
RETURNING account_id;
