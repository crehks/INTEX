SELECT name, relationship
FROM public_partner
WHERE is_public
ORDER BY sort_order, partner_id;
