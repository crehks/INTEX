-- App query: inquiry types for the inquiry form dropdown (code is used in ?type= links).
SELECT inquiry_type_id, code, label
FROM inquiry_type
ORDER BY inquiry_type_id;
