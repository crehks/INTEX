-- Inquiry form, first-time sender: a new Lite CRM account in status 1 (New), owned by
-- the staff member who handles this inquiry type (inquiry_type.default_owner_user_id).
-- $1 name (organization, or the person's name), $2 is_organization, $3 inquiry_type_id.
INSERT INTO crm_account (name, is_organization, account_type_id, crm_status_id, owner_user_id)
VALUES ($1, $2, $3, 1, (SELECT default_owner_user_id FROM inquiry_type WHERE inquiry_type_id = $3))
RETURNING account_id;
