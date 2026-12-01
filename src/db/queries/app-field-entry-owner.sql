-- App query: who recorded an entry and its review status, read before Q9 so one staff
-- member can never overwrite another's entry by sending its UUID, and so a retry can be
-- told the entry's real status. No row = a new entry.
SELECT recorded_by, review_status
FROM field_entry
WHERE entry_id = $1;
