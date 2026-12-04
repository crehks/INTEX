-- App query: one public partner by id, for the delete confirmation page.
SELECT partner_id, name, relationship, sort_order, is_public
FROM public_partner
WHERE partner_id = $1;
