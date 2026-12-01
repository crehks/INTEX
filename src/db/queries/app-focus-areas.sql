-- App query (not one of the IS 402 Q1-Q16): the three focus areas for the Home page cards.
-- Read from the database rather than typed into the template so names and summaries have one source.
SELECT focus_area_id, name, slug, summary
FROM focus_area
ORDER BY sort_order;
