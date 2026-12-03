-- App query: staff who can own an account: active editors and admins (viewers are field
-- staff and never see inquiries).
SELECT user_id, display_name
FROM app_user
WHERE is_active = true AND role IN ('editor', 'admin')
ORDER BY display_name;
