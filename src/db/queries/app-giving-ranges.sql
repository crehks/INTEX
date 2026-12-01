-- App query: giving ranges for donors and funders on the inquiry form.
SELECT giving_range_id, label
FROM giving_range
ORDER BY sort_order;
