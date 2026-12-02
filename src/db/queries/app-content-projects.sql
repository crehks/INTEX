-- App query: projects a business profile can describe (form dropdown).
SELECT project_id, name FROM project WHERE is_business = true ORDER BY name;
