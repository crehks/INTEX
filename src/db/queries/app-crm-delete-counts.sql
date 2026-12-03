-- App query: what an account holds, for the delete confirm page.
SELECT (SELECT count(*) FROM inquiry i JOIN contact c ON c.contact_id = i.contact_id WHERE c.account_id = $1)::int AS inquiries,
       (SELECT count(*) FROM contact WHERE account_id = $1)::int AS contacts,
       (SELECT count(*) FROM crm_note WHERE account_id = $1)::int AS notes;
