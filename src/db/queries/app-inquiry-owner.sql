-- Inquiry form: who will answer, for the thank-you page and the staff notification.
SELECT u.display_name, u.email, t.label AS type_label
FROM inquiry_type t
LEFT JOIN app_user u ON u.user_id = t.default_owner_user_id
WHERE t.inquiry_type_id = $1;
