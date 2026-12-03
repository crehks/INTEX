-- App query: remove an account's contacts (only run for an account with no inquiries; inquiry rows would block it).
DELETE FROM contact WHERE account_id = $1;
