-- App query: Story-type field entries a story can be written about (form dropdown).
SELECT fe.entry_id, fe.entry_date, fe.review_status, p.name AS project
FROM field_entry fe
JOIN entry_type et ON et.entry_type_id = fe.entry_type_id AND et.code = 'story'
JOIN project p ON p.project_id = fe.project_id
ORDER BY fe.entry_date DESC;
