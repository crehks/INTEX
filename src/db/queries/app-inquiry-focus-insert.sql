-- Inquiry form: one row per focus area ("pillar") the sender ticked.
INSERT INTO inquiry_focus_area (inquiry_id, focus_area_id)
VALUES ($1, $2);
