-- App query: what an inquiry holds, for the delete confirm page.
SELECT (SELECT count(*) FROM email_message WHERE inquiry_id = $1 AND status <> 'draft')::int AS replies,
       (SELECT count(*) FROM email_message WHERE inquiry_id = $1 AND status = 'draft')::int AS drafts,
       (SELECT count(*) FROM crm_note WHERE inquiry_id = $1)::int AS notes;
