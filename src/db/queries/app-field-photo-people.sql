SELECT c.person_name
FROM photo_consent pc
JOIN consent c USING (consent_id)
WHERE pc.photo_id = $1;
