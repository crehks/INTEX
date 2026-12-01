# SR&C site: operations notes

Planned files, written in later steps: `admin-guide.md` (KR2: publish, approve, export without developer help), `runbook.md` (deploy, environment properties, backup and restore), `handoff.md`.

## Checking application health

| Endpoint | Checks | Use it for | Responses |
|---|---|---|---|
| `GET /health` | The Node process is up. No database call. | The **ALB target group health check** (path `/health`, HTTP, expect 200). | `200 {"status":"ok"}` |
| `GET /health/deep` | The process **and** a `SELECT 1` on the database. | People and monitoring: "is the site able to read data?" | `200 {"status":"ok"}` or `503 {"status":"error"}` |

- `/health` is deliberately shallow. If it checked the database, a short RDS blip would fail every instance at once and the ALB would pull the whole site.
- Neither response says why something failed (it is public). The cause is written to the application log (`[health/deep] database check failed: ...`), which is in the Beanstalk logs.
- Both are exempt from the HTTP-to-HTTPS redirect, because the ALB calls them over plain HTTP inside the VPC.
- Quick check from a laptop: `curl -i https://<domain>/health` and `curl -i https://<domain>/health/deep`.

## Database roles

Defined in `db/sr&c_schema.sql` (schema, two group roles) and `db/app-role.sql` (the app's role). `npm run db:load` runs both.

| Role | Type | Who uses it | Privileges |
|---|---|---|---|
| RDS master user (`postgres` locally) | LOGIN, schema owner | Only `npm run db:load` and the DBA, via `DB_ADMIN_USER` | Owns every table; can create, drop and grant. Never used by the running app. |
| `srca_web` | NOLOGIN group | The running app, through a login that is a member | Exactly what Q1-Q16 and `app-focus-areas.sql` need (table below). No DELETE, no CREATE, no superuser. |
| `srca_web_login` (AWS) / `srca_web_local` (laptop) | LOGIN, member of `srca_web` | `DB_USER` in Beanstalk / `.env` | Inherits `srca_web` only. Created by hand on RDS: `CREATE ROLE srca_web_login LOGIN PASSWORD '...'; GRANT srca_web TO srca_web_login;` (password in Secrets Manager, never in the repo). `db:load` creates the local one. |
| `srca_app` | NOLOGIN group (from the schema file) | Not used by the app | SELECT, INSERT, UPDATE, DELETE on all tables; UPDATE/DELETE revoked on `audit_log`. Broader than the app needs; kept because the IS 402 schema defines it. |
| `srca_readonly` | NOLOGIN group (from the schema file) | Reporting / read-only analysis | SELECT on all tables except `app_user`. |

`srca_web` grants (each derived from the queries that use it):

| Table | Privileges | Needed by |
|---|---|---|
| focus_area | SELECT | Q2, Q3, Q7, app-focus-areas |
| program, province | SELECT | Q2, Q3 |
| project | SELECT | Q2, Q3, Q10, Q15 |
| metric_type, entry_metric | SELECT | Q1, Q2, Q15 |
| entry_type | SELECT | Q10 |
| result_baseline | SELECT | Q1 |
| photo, photo_consent | SELECT | Q4 |
| content_item, content_version | SELECT | Q5 |
| inquiry, inquiry_type, inquiry_focus_area | SELECT | Q7, Q8 |
| crm_account, crm_status | SELECT | Q7, Q16 |
| email_message | SELECT | Q8 |
| ai_triage, ai_run | SELECT | Q13, Q14 |
| donor_update_figure | SELECT | Q15 |
| app_user | SELECT on `user_id`, `display_name`, `email`, `password_hash`, `role`, `is_active`, `mfa_enabled_at` only; no UPDATE | Q7, Q10, Q16 (names); `app-login-user` (sign-in), `app-session-user` (re-read every staff request). MFA secret stays unreadable; passwords are set by `scripts/set-dev-passwords.js` as the schema owner, never by the app |
| contact | SELECT, INSERT, UPDATE | Q6 (upsert), Q7, Q8, Q16 |
| field_entry | SELECT, INSERT, UPDATE | Q9 (sync), Q11 (approve), reads in Q1/Q2/Q4/Q8/Q10/Q15 |
| consent | SELECT, UPDATE | Q12 (withdraw), Q4 |
| audit_log | INSERT only | Q11, Q16 (append-only; the app cannot read or change it) |
| sequences `contact_contact_id_seq`, `audit_log_audit_id_seq` | USAGE | Q6, Q11, Q16 |

Tested 2026-11-30 on PostgreSQL 16 as `srca_web_local`: all 17 queries run; re-tested 2026-12-01 after the sign-in grants (reading `password_hash` now allowed, `mfa_secret_enc` and any UPDATE on `app_user` refused). In the 2026-11-30 test reading `app_user.password_hash` or `audit_log`, DELETE, UPDATE on `audit_log`, CREATE TABLE and DROP TABLE are all refused. When a new query touches a new table or column, add the grant to `db/app-role.sql` and this table.

## Caching and compression

- Text responses (HTML, CSS, JS, JSON, webmanifest) are compressed by the `compression` middleware in the app (brotli or gzip). Responses under 1 KB are sent as is (compressing them costs more than it saves). This does not depend on Beanstalk's nginx settings.
- `Cache-Control` per kind of file: `/fonts/*` 1 year `immutable` (new font = new file name); `/field/*` 1 day (the field app keeps its assets; the service worker will precache them); everything else (`/css`, `/js`, favicon) 5 minutes then revalidate, so a brand change in `tokens.css` is live within minutes of a deploy.

## Field app budget

The field app (`/field`) must stay under 1 MB on first load and work on slow 3G. Check with the app running: `npm run budget` (exits non-zero over budget or if any third-party asset appears). Measured 2026-11-30: 5,301 bytes. The field layout must not load `fonts.css`, `site.css`, `nav.js`, images, or anything from another host.

## CSRF and the offline field app

Forms carry a hidden `_csrf` token from the session; the field sync POST sends the same token in an `X-CSRF-Token` header instead. Because sync only ever runs when the phone is online, the field app will fetch a fresh token from a small `no-store` endpoint immediately before each sync batch (never from the cached `/field` page), so a page cached for days can never send a stale token.

## Adding the impact map later (CSP)

The Content-Security-Policy only allows files from this site. When the map is built:
- self-host Leaflet's JS and CSS under `/public` (no CDN), and
- add the OpenStreetMap tile host to `img-src` in `src/app.js` (helmet `contentSecurityPolicy.directives`), for example `img-src 'self' data: https://tile.openstreetmap.org`.
Keep the map off `/field` (field budget).
