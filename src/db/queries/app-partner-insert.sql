INSERT INTO public_partner (name, relationship, sort_order, is_public)
VALUES ($1, $2, $3, $4)
RETURNING partner_id;
