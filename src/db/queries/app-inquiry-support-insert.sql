-- Inquiry form: one row per type of support the sender ticked.
INSERT INTO inquiry_support_type (inquiry_id, support_type_id)
VALUES ($1, $2);
