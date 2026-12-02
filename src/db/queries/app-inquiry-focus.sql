-- App query: the focus areas (pillars) one inquiry asked about.
SELECT fa.name
FROM inquiry_focus_area ifa
JOIN focus_area fa ON fa.focus_area_id = ifa.focus_area_id
WHERE ifa.inquiry_id = $1
ORDER BY fa.sort_order;
