-- App query: CRM status choices (New ... Closed), in pipeline order.
SELECT crm_status_id, label
FROM crm_status
ORDER BY sort_order;
