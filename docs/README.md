# SR&C site: operations notes

Technical notes for whoever maintains the site. Day-to-day staff instructions are in the SR&C Admin Guide; step-by-step operations (deploy, environment properties, backup and restore) are in docs/runbook.md.

## System overview

**What it is:** one Node.js / Express app (EJS pages) that serves three things: the public site, the staff admin site (`/admin`), and the offline field app (`/field`, an installable web app). Data lives in one PostgreSQL database.

**Where it runs (AWS, Sydney ap-southeast-2):**
- Elastic Beanstalk environment `src-website`: Node on Amazon Linux 2023, 1 to 2 `t3.micro` instances behind an HTTPS load balancer (ACM certificate).
- Amazon RDS PostgreSQL (`db.t4g.small`) in private subnets, with 7-day automated backups.
- Database login stored in Secrets Manager (`srcwebsite/prod/db-credentials`) and passed to the app as `DB_CREDENTIALS`.
- Security groups chained so only the load balancer reaches the app and only the app reaches the database.

**How data moves:**
- **Inquiry:** public form → `inquiry` and `contact` → staff triage (AI suggests, a person decides) → reply logged → Lite CRM account.
- **Field entry:** phone saves offline → `POST /field/api/sync` when there is signal → Review queue → approved entries feed the public results.
- **Updates and stories:** drafts in the admin site → Publish makes one version live; every version is kept.

**Where the code is:** routes in `src/routes/`, pages in `src/views/`, SQL in `src/db/queries/`, role rules in `src/access.js`, field app scripts in `public/js/field-*.js`.

**Changing or extending it:** a new page = a route plus a view; a new query that touches a new table or column needs a grant in `db/app-role.sql` and the table below; bump `VERSION` in `public/field/sw.js` when a cached field file changes.
Further operations docs (admin guide, runbook) are not written; deployment notes are in the INTEX `DEPLOY_TODO.md`.

The homepage story ordering feature needs `db/migrations/2026-12-03-home-featured-stories.sql`, and the admin-managed public partner list needs `db/migrations/2026-12-03-public-partners.sql`, applied by the database owner before deploying their code. Re-run `db/app-role.sql` afterwards. The story migration adds no story, photo or consent data; the partner migration seeds the currently approved partner names and relationships.

## Signing in locally without a database

Step-by-step for the three local-only test accounts (`test.admin`, `test.editor`, `test.field` `@srca.test`): `docs/localloginguide.md`.

## Checking application health

| Endpoint | Checks | Use it for | Responses |
| Dec 3, 2026 | [teammate's name] | Manual snapshot, restored to a new instance | Restore succeeded |
| `GET /health` | The Node process is up. No database call. | The **ALB target group health check** (path `/health`, HTTP, expect 200). | `200 {"status":"ok"}` |
| `GET /health/deep` | The process **and** a `SELECT 1` on the database. | People and monitoring: "is the site able to read data?" | `200 {"status":"ok"}` or `503 {"status":"error"}` |

- `/health` is deliberately shallow. If it checked the database, a short RDS blip would fail every instance at once and the ALB would pull the whole site.
- Neither response says why something failed (it is public). The cause is written to the application log (`[health/deep] database check failed: ...`), which is in the Beanstalk logs.
- Both are exempt from the HTTP-to-HTTPS redirect, because the ALB calls them over plain HTTP inside the VPC.
- Quick check from a laptop: `curl -i https://<domain>/health` and `curl -i https://<domain>/health/deep`.

## Database roles

Defined in `db/app-role.sql` only. Since 2026-12-01 the IS 402 schema file `db/sr&c_schema.sql` creates no roles or grants (Cameron removed them), so least privilege for the app lives entirely in `app-role.sql`. `npm run db:load` runs the schema, then the role file.

| Role | Type | Who uses it | Privileges |
|---|---|---|---|
| RDS master user (`postgres` locally) | LOGIN, schema owner | Only `npm run db:load` and the DBA, via `DB_ADMIN_USER` | Owns every table; can create, drop and grant. Never used by the running app. |
| `srca_web` | NOLOGIN group | The running app, through a login that is a member | Exactly what Q1-Q16 and the `app-*.sql` queries need (table below). DELETE only on `entry_metric`; no CREATE, no superuser. |
| `srca_web_login` (AWS) / `srca_web_local` (laptop) | LOGIN, member of `srca_web` | AWS: `username` in the Secrets Manager secret `srcwebsite/prod/db-credentials` (injected by Beanstalk as `DB_CREDENTIALS`) / laptop: `DB_USER` in `.env` | Inherits `srca_web` only. Created by hand on RDS: `CREATE ROLE srca_web_login LOGIN PASSWORD '...'; GRANT srca_web TO srca_web_login;` (username and password stored together in Secrets Manager, never in the repo or Beanstalk properties). `db:load` creates the local one. |

`srca_web` grants (each derived from the queries that use it):

| Table | Privileges | Needed by |
|---|---|---|
| focus_area | SELECT | Q2, Q3, Q7, app-focus-areas |
| program, province | SELECT | Q2, Q3 |
| project | SELECT | Q2, Q3, Q10, Q15 |
| metric_type | SELECT | Q1, Q2, Q15, field form |
| entry_metric | SELECT, INSERT, DELETE | Q1, Q2, Q15 (read); field sync inserts an entry's metrics and deletes them only to replace them with a newer version (approved 2026-12-01) |
| entry_type | SELECT | Q10, field form |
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
| consent | SELECT, INSERT, UPDATE | Q12 (withdraw), Q4, review queue; field sync inserts story consent (never deletes) |
| public_partner | SELECT, INSERT, UPDATE | Public About roster and admin partner editor; public display is read-only and admin routes enforce the role |
| audit_log | INSERT only | Q11, Q16 (append-only; the app cannot read or change it) |
| sequences `contact_contact_id_seq`, `audit_log_audit_id_seq` | USAGE | Q6, Q11, Q16 |

Tested 2026-11-30 on PostgreSQL 16 as `srca_web_local`: all 17 queries run; re-tested 2026-12-01 after the sign-in grants (reading `password_hash` now allowed, `mfa_secret_enc` and any UPDATE on `app_user` refused). In the 2026-11-30 test reading `app_user.password_hash` or `audit_log`, DELETE, UPDATE on `audit_log`, CREATE TABLE and DROP TABLE are all refused. When a new query touches a new table or column, add the grant to `db/app-role.sql` and this table.

## Caching and compression

- Text responses (HTML, CSS, JS, JSON, webmanifest) are compressed by the `compression` middleware in the app (brotli or gzip). Responses under 1 KB are sent as is (compressing them costs more than it saves). This does not depend on Beanstalk's nginx settings.
- The field app has its own service worker (`/field/sw.js`, scope `/field`, served `no-cache` with `Service-Worker-Allowed: /field`). It caches only the app shell (field pages, CSS, JS, icons, `offline.html`) and never `/field/api/*`. Bump `VERSION` in `sw.js` whenever a cached file changes. Explained for the pitch in `docs/field-offline-explained.md`; acceptance test in `docs/field-offline-test.md`.
- `Cache-Control` per kind of file: `/fonts/*` 1 year `immutable` (new font = new file name); `/field/*` 1 day (the field app keeps its assets; the service worker will precache them); everything else (`/css`, `/js`, favicon) 5 minutes then revalidate, so a brand change in `tokens.css` is live within minutes of a deploy.

## Field app budget

The field app (`/field`) must stay under 1 MB on first load and work on slow 3G. Check with the app running: `npm run budget` (exits non-zero over budget or if any third-party asset appears). The script signs in first (`BUDGET_EMAIL`, default the seed viewer; password from `BUDGET_PASSWORD` or `DEV_SEED_PASSWORD`, never a file) and measures `/field` and `/field/new` together. Measured 2026-12-01 (offline pass): 28,238 bytes for both pages, CSS, the four field scripts, the service worker and the offline page; the service worker also saves the two install icons (31 KB) on that first visit, about 59 KB in all. The field layout must not load `fonts.css`, `site.css`, `nav.js`, images, or anything from another host.

## CSRF and the offline field app

Forms carry a hidden `_csrf` token from the session; the field sync POST sends the same token in an `X-CSRF-Token` header instead. Because sync only ever runs when the phone is online, the field app fetches a fresh token from `GET /field/api/token` (`no-store`) immediately before each sync (never from the cached page), so a page cached for days can never send a stale token. A CSRF failure on `/field/api/*` answers JSON `{"status":"csrf"}` and the client refetches once.

## Field sync API (`POST /field/api/sync`)

One entry per request, JSON, max 32 KB, `X-CSRF-Token` header. The phone makes the entry UUID, so the call is idempotent and the offline queue can replay it: new UUID = insert; same UUID with a newer `recorded_at` = replace (Q9, newer wins) and back to pending; same or older = no change. Every one of those answers `200 {"status":"synced","entry_id","applied","outcome","review_status"}`. `400 invalid` + `errors` (do not retry unchanged), `401 signed_out`, `403 forbidden` (another user's UUID), `500 error` (retry later). `recorded_by` always comes from the session. Rules: `src/fieldEntry.js`.

## Adding the impact map later (CSP)

The Content-Security-Policy only allows files from this site. When the map is built:
- self-host Leaflet's JS and CSS under `/public` (no CDN), and
- add the OpenStreetMap tile host to `img-src` in `src/app.js` (helmet `contentSecurityPolicy.directives`), for example `img-src 'self' data: https://tile.openstreetmap.org`.
Keep the map off `/field` (field budget).
