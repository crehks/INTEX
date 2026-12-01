-- App query: the named staff contacts shown on /contact (brief: "named contact person(s)"),
-- and which inquiry types each one answers. Only active staff who chose to be listed.
SELECT u.user_id, u.display_name, u.public_title, t.label AS answers
FROM app_user u
JOIN inquiry_type t ON t.default_owner_user_id = u.user_id
WHERE u.show_on_contact_page = true AND u.is_active = true
ORDER BY u.user_id, t.inquiry_type_id;
