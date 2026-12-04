-- Least-privilege role for the web app (IS 404 / brief: least privilege).
-- Run AFTER db/sr&c_schema.sql, as the schema owner (RDS master user or local postgres).
-- npm run db:load runs it automatically.
--
-- srca_web is a NOLOGIN group role: it holds the grants. The login the app actually
-- uses is created outside this file (its password must never be in the repo):
--   CREATE ROLE srca_web_login LOGIN PASSWORD '...';  GRANT srca_web TO srca_web_login;
-- and DB_USER / DB_PASSWORD in the Beanstalk environment point at that login.
--
-- Every grant below is derived from the SQL the app runs (src/db/queries/*.sql);
-- the query that needs it is named beside it. Nothing else is granted, so a bug or an
-- injected statement cannot read password hashes, read the audit log, delete rows or
-- change the schema. Adding a query that touches a new table means adding its grant here.
-- Re-runnable: it revokes everything first, then grants.

DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'srca_web') THEN
    CREATE ROLE srca_web NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
END $$;

-- Start from nothing on every table and sequence (drops grants from any earlier run).
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM srca_web;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM srca_web;
-- No CREATE on the schema: the app can never create or alter tables (PG15+ already
-- withholds this from PUBLIC; stated explicitly so it holds on any version).
REVOKE CREATE ON SCHEMA public FROM srca_web;
GRANT USAGE ON SCHEMA public TO srca_web;

-- Read-only lookups and public content
GRANT SELECT ON focus_area TO srca_web;          -- Q2, Q3, Q7, app-focus-areas
GRANT SELECT ON program TO srca_web;             -- Q2, Q3
GRANT SELECT ON project TO srca_web;             -- Q2, Q3, Q10, Q15
GRANT SELECT ON province TO srca_web;            -- Q3
GRANT SELECT ON metric_type TO srca_web;         -- Q1, Q2, Q15
GRANT SELECT ON entry_type TO srca_web;          -- Q10
GRANT SELECT ON entry_metric TO srca_web;        -- Q1, Q2, Q15, review queue
-- Field sync (approved by Cameron 2026-12-01): INSERT the entry's metrics, and DELETE them
-- only to replace them when a newer version of the same entry arrives. Besides the Lite CRM delete
-- below, the only DELETE the app has.
GRANT INSERT, DELETE ON entry_metric TO srca_web;
GRANT SELECT ON result_baseline TO srca_web;     -- Q1
GRANT SELECT ON photo, photo_consent TO srca_web;-- Q4
GRANT INSERT ON photo, photo_consent TO srca_web;-- Field photo sync
GRANT SELECT ON content_item, content_version TO srca_web; -- Q5
GRANT SELECT ON public_partner TO srca_web; -- app-public-partners, app-admin-partner-list
GRANT SELECT ON inquiry, inquiry_type, inquiry_focus_area TO srca_web; -- Q7, Q8
GRANT SELECT ON crm_account, crm_status TO srca_web;       -- Q7, Q16
GRANT SELECT ON email_message TO srca_web;       -- Q8
GRANT SELECT ON ai_triage, ai_run TO srca_web;   -- Q13, Q14
GRANT SELECT ON donor_update_figure TO srca_web; -- Q15
-- Inquiry form lookups (design overhaul, 2026-12-01): dropdowns and checkboxes.
GRANT SELECT ON country, support_type, giving_range TO srca_web; -- app-countries, app-support-types, app-giving-ranges

-- app_user: column-level, never the whole table.
--   user_id, display_name  - Q7, Q10, Q16 join for a display name
--   email, password_hash, is_active, mfa_enabled_at - app-login-user (sign-in)
--   role, is_active        - app-session-user (reloaded on every staff request)
-- mfa_secret_enc stays unreadable until the TOTP step (Thursday) needs it, and the app
-- can now UPDATE only the columns granted below (Staff accounts page); scripts/set-dev-passwords.js
-- still sets the seed accounts' passwords as the schema owner.
--   public_title, show_on_contact_page - app-contact-people (named contacts on /contact)
GRANT SELECT (user_id, display_name, email, password_hash, role, is_active, mfa_enabled_at, public_title, show_on_contact_page, must_change_password, created_at) ON app_user TO srca_web;
-- Staff accounts page (app-user-*): admins add people, change role/name, deactivate and reset passwords through the app.
-- Column-level only, so the app still cannot touch email after creation, mfa_secret_enc, public_title or created_at, and never deletes a user.
-- [extra, not from class: column-level GRANT, same as the audit_log one below]
GRANT INSERT (email, display_name, role, password_hash, is_active, show_on_contact_page, must_change_password) ON app_user TO srca_web;
GRANT UPDATE (display_name, role, is_active, password_hash, must_change_password) ON app_user TO srca_web;
GRANT USAGE ON SEQUENCE app_user_user_id_seq TO srca_web;  -- app-user-insert

-- Writes
-- Q6: INSERT ... ON CONFLICT DO UPDATE ... RETURNING needs INSERT, UPDATE, and SELECT
-- (the conflict check, the SET reads contact.phone, RETURNING reads contact_id).
GRANT SELECT, INSERT, UPDATE ON contact TO srca_web;
-- Q9 (upsert, newer wins), Q10/Q15/Q1/Q2/Q4 (reads), Q11 (approve).
GRANT SELECT, INSERT, UPDATE ON field_entry TO srca_web;
-- Q12: withdraw consent (UPDATE with a WHERE, so SELECT is needed too); Q4 reads it.
GRANT SELECT, UPDATE ON consent TO srca_web;
-- Field sync: consent rows for people in a story. Never deleted (withdrawal is Q12, an UPDATE).
GRANT INSERT ON consent TO srca_web;
-- Inquiry form (POST /contact, routes/public.js): a new CRM account for a first-time
-- sender, then the inquiry and its focus-area and support-type rows. INSERT only;
-- SELECT on inquiry is already granted above (Q7, Q8) and is needed for RETURNING.
GRANT INSERT ON crm_account, inquiry, inquiry_focus_area, inquiry_support_type TO srca_web;
-- Q11, Q16: append-only audit trail. INSERT only: no SELECT, UPDATE or DELETE.
GRANT INSERT ON audit_log TO srca_web;
-- Review page label "edited after earlier review" (app-review-prior.sql): read only which
-- entry was approved/returned and when. NOT detail, actor or ip_hash. [extra, not from class: column-level GRANT]
GRANT SELECT (entity_table, entity_id, action, occurred_at) ON audit_log TO srca_web;

-- Inquiry dashboard (feature/dashboardandCSV, 2026-12-02). Column-level UPDATEs, so the app
-- can change only these fields and never rewrite an inquiry's message or an account's name.
GRANT UPDATE (closed_at, closed_by) ON inquiry TO srca_web;          -- app-inquiry-close
GRANT UPDATE (crm_status_id, owner_user_id) ON crm_account TO srca_web; -- app-account-status-update, app-account-owner-update
GRANT SELECT, INSERT ON crm_note TO srca_web;                        -- app-note-insert, app-inquiry-notes
GRANT INSERT ON email_message TO srca_web;                           -- app-reply-insert (SELECT already granted above)

-- Lite CRM tab (feature/lite-crm, 2026-12-03). Edit account details, and delete an account that has no inquiries (admin only in the app).
-- Adding a contact needs nothing new (contact INSERT and its sequence are granted above); the country edit uses the existing contact UPDATE.
GRANT UPDATE (name, is_organization, account_type_id) ON crm_account TO srca_web; -- app-crm-account-update (status and owner columns were granted above)
GRANT DELETE ON contact, crm_account TO srca_web;                    -- app-crm-contacts-delete, app-crm-account-delete (an account's notes go with it: crm_note ON DELETE CASCADE)

-- CMS and consent withdrawal (feature/CMSconsentandprivacy, 2026-12-02).
GRANT INSERT ON content_item, content_version TO srca_web;                  -- app-content-item-insert, app-content-version-insert
GRANT UPDATE (home_featured_order) ON content_item TO srca_web; -- app-content-home-feature
GRANT INSERT ON public_partner TO srca_web; -- app-partner-insert (admin-only route)
GRANT UPDATE (name, relationship, sort_order, is_public, updated_at) ON public_partner TO srca_web; -- app-partner-update (admin-only route)
GRANT DELETE ON public_partner TO srca_web; -- app-partner-delete (admin-only route, confirmed)
GRANT UPDATE (status, published_by, published_at) ON content_version TO srca_web; -- publish / archive / unpublish only; title and body are never rewritten

-- AI triage and draft replies (feature/ai-triage, 2026-12-02). [extra, not from class]: the
-- column-level UPDATE below lets the app record only a staff member's review of a suggestion.
GRANT INSERT ON ai_run, ai_triage TO srca_web;                       -- app-ai-run-insert, app-ai-triage-insert (SELECT already granted above)
GRANT UPDATE (final_type_id, final_focus_area_id, final_value_tier, final_is_spam,
              final_owner_user_id, reviewed_by, reviewed_at) ON ai_triage TO srca_web; -- app-ai-triage-review; predicted_* can never be changed

-- Identity sequences for the tables the app inserts into with a generated id.
-- (field_entry ids are client-generated UUIDs, so it needs no sequence.)
GRANT USAGE ON SEQUENCE contact_contact_id_seq TO srca_web;     -- Q6
GRANT USAGE ON SEQUENCE audit_log_audit_id_seq TO srca_web;     -- Q11, Q16
GRANT USAGE ON SEQUENCE crm_account_account_id_seq TO srca_web; -- app-account-insert
GRANT USAGE ON SEQUENCE inquiry_inquiry_id_seq TO srca_web;     -- app-inquiry-insert
GRANT USAGE ON SEQUENCE crm_note_note_id_seq TO srca_web;       -- app-note-insert
GRANT USAGE ON SEQUENCE content_item_content_id_seq TO srca_web;       -- app-content-item-insert
GRANT USAGE ON SEQUENCE public_partner_partner_id_seq TO srca_web; -- app-partner-insert
GRANT USAGE ON SEQUENCE content_version_version_id_seq TO srca_web;    -- app-content-version-insert
GRANT USAGE ON SEQUENCE email_message_email_id_seq TO srca_web; -- app-reply-insert
GRANT USAGE ON SEQUENCE ai_run_ai_run_id_seq TO srca_web;           -- app-ai-run-insert

-- DELETE is granted only on entry_metric (field sync) and contact + crm_account (Lite CRM delete, which the app refuses when the account has inquiries).

-- Delete inquiry, and archive / delete updates (2026-12-03). The app deletes an inquiry's logged emails and drafts, and keeps its notes
-- on the account by clearing their inquiry link; the inquiry's focus, support and AI-triage rows go with it (ON DELETE CASCADE).
GRANT DELETE ON inquiry, email_message TO srca_web;                         -- app-inquiry-delete, app-inquiry-emails-delete
GRANT UPDATE (inquiry_id) ON crm_note TO srca_web;                          -- app-inquiry-notes-detach
-- Archiving only sets content_item.archived_at; only an archived item can be deleted (its versions go with it: ON DELETE CASCADE).
GRANT UPDATE (archived_at) ON content_item TO srca_web;                     -- app-content-archive, app-content-restore
GRANT DELETE ON content_item TO srca_web;                                   -- app-content-delete
