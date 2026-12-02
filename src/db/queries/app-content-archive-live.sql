-- App query: retire the version that is live (status published -> archived), so an item
-- never has two published versions. Runs in the same transaction as the publish below.
UPDATE content_version SET status = 'archived'
WHERE content_id = $1 AND status = 'published';
