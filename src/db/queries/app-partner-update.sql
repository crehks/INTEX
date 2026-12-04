UPDATE public_partner
SET name = $2, relationship = $3, sort_order = $4, is_public = $5, updated_at = now()
WHERE partner_id = $1
RETURNING partner_id;
