-- Copied verbatim from db/srca_queries.sql. Edit both or neither.
-- Q3. Impact map: public projects with a village-level point (raw entry GPS is never published).
SELECT p.project_id, p.name, p.is_business, p.latitude, p.longitude, fa.name AS pillar, pv.name AS province
FROM project p
JOIN program pr USING (program_id)
JOIN focus_area fa USING (focus_area_id)
JOIN province pv USING (province_id)
WHERE p.show_on_public_map AND p.latitude IS NOT NULL;
