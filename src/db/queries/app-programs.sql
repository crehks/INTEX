-- App query (not one of the IS 402 Q1-Q16): the programs under each focus area, for the
-- expandable focus-area panels on Home. Planned programs are shown with their status.
SELECT focus_area_id, name, description, status
FROM program
ORDER BY sort_order;
