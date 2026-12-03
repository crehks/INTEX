-- App query: one consent by id (to check it exists and is still active before withdrawing).
SELECT consent_id, person_name, withdrawn_at FROM consent WHERE consent_id = $1;
