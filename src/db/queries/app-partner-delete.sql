-- App query: permanently remove one public partner (admin only; the route writes the audit row).
DELETE FROM public_partner WHERE partner_id = $1
RETURNING partner_id, name;
