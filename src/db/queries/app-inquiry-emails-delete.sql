-- App query: delete the replies and drafts logged on an inquiry (they hold its personal details).
DELETE FROM email_message WHERE inquiry_id = $1;
