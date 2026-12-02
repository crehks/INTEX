-- App query: every consent with the entry it belongs to, how many photos and published
-- stories rely on it, and who withdrew it, for /admin/photos. Newest consent first.
SELECT c.consent_id, c.person_name, c.is_minor, c.guardian_name, c.consent_scope, c.consented_at,
       c.withdrawn_at, c.withdrawal_note, wu.display_name AS withdrawn_by_name,
       fe.entry_date, et.label AS entry_type, p.name AS project,
       (SELECT COUNT(*) FROM photo_consent pc WHERE pc.consent_id = c.consent_id) AS photos,
       (SELECT COUNT(*) FROM content_item ci JOIN content_version cv ON cv.content_id = ci.content_id AND cv.status = 'published'
         WHERE ci.entry_id = c.entry_id) AS stories
FROM consent c
JOIN field_entry fe ON fe.entry_id = c.entry_id
JOIN entry_type et ON et.entry_type_id = fe.entry_type_id
JOIN project p ON p.project_id = fe.project_id
LEFT JOIN app_user wu ON wu.user_id = c.withdrawn_by
ORDER BY c.consented_at DESC, c.person_name;
