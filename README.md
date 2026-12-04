# SR&C website and field app

The website, staff tools and phone app for **Solomon Rise & Care Association (SR&C)**, a nonprofit in the Solomon Islands. It was built by a student team for the BYU Information Systems Junior Core INTEX project (Fall 2026).

Live site: https://intex.4-02.is404.net

**How to read this file.** Part 1 is for anyone, with no technical background. Part 2 is for the person who runs or changes the software. Part 3 is the technical reference for developers.

---

# Part 1: What this is (no technical knowledge needed)

## What the system does

It has three parts that share one database:

1. **The public website.** Anyone can learn what SR&C does, see its results, read updates and stories, and send a message through the contact form. There is no donate button and no payment feature, on purpose.
2. **The staff site.** SR&C staff sign in to review the work reported from the field, answer people who wrote in, keep track of supporters and partners, publish updates, and manage photo permissions.
3. **The field app.** Field workers use it on a phone to record the work they did in a village. It works with no signal: entries are saved on the phone and sent automatically when the phone is back online.

## Who can do what

Every staff member has one of three roles. Higher roles can do everything the lower ones can.

| Role | Typical person | Can do |
|---|---|---|
| **Viewer** | Field worker | Sign in, see the dashboard, record and send field entries |
| **Editor** | Office staff | Everything a viewer can, plus: review and approve field entries, handle inquiries, use the Lite CRM, publish updates and stories, handle photo consent |
| **Admin** | Manager | Everything an editor can, plus: download the CRM export, add and deactivate staff accounts, permanently delete records |

A person can never approve their own field entry. Someone else has to.

## Everyday tasks

Sign in at `/login` on the site (for example https://intex.4-02.is404.net/login). Viewers land in the field app; editors and admins land on the staff dashboard.

**Record field work (viewer or higher).** Open the Field app, choose "Record an entry", fill in the project, type, date and numbers, tick consent for anyone named in a story, and optionally add one photo once photo consent is recorded. Press save. It is stored on the phone first and sent when there is signal. The entry list shows *Sent*, *Waiting to send* or *Needs a fix*. If an office reviewer sends an entry back, the reviewer's note is shown and you can edit and resend it.

**Review field entries (editor or admin).** Open **Review queue**. Read the entry, then **Approve** or **Return** (a note is required when returning). Only approved entries count in the public results. An entry that was edited after an earlier review is labelled so you can see it changed.

**Answer inquiries (editor or admin).** Open **Inquiries**. People who used the contact form appear here, newest first. Messages with no reply after 5 business days are flagged. Open one to read it, change its status, assign an owner, add a note, send a reply (the reply is logged), or close it. The **AI suggestion** button proposes a category and a draft reply; nothing is sent until a person edits and sends it. Only an admin can permanently delete an inquiry.

**Track supporters and partners (editor or admin).** **Lite CRM** lists every organization or person, their contacts, inquiries and notes. Editors can add contacts and notes and change status or owner. Only an admin can delete an account, and not one that has inquiries.

**Publish an update or story (editor or admin).** Open **Updates and results**, create an item, and save. Each save creates a new draft; nothing is public until you press **Publish**. Unpublish takes it down. Editors can archive an item; only an admin can delete one for good, and only from the archive. A story can only go live if it is linked to an approved field entry with story consent.

**Withdraw someone's consent (editor or admin).** Open **Photos and consent**, find the consent, and press Withdraw with a short reason. Their photo or story disappears from the public pages straight away. One limit: the photos built into the Home page are not connected to the consent list, so if a person appears in one of those, someone has to remove that picture from the website files.

**Download the CRM export (admin).** **CRM export** gives a spreadsheet (CSV) of accounts and contacts. Each download is recorded.

**Manage staff (admin).** **Staff accounts**: add a person, change their role, reset a password (a temporary password is shown once, so copy it then), or deactivate someone who has left. Deactivated people are locked out immediately.

**Change your own password.** Use the password page in the staff menu.

## Privacy and safety in plain words

- Photos and stories appear publicly only if the entry is approved **and** every person shown has given permission. Withdrawing permission removes them.
- Visitors' IP addresses are not stored in readable form.
- Important staff actions (approvals, returns, consent withdrawals, exports, account changes) are written to a log that the app itself cannot read or edit.
- The privacy page on the site is a **draft**. SR&C should review it, confirm the retention periods it proposes, and then remove the "Draft" banner.
- The AI feature only sees the text of an inquiry, with emails and phone numbers removed, never names or field data. It is off unless someone configures it, and if it fails staff simply work by hand. While a free AI key is used, press the AI button only on test inquiries; real donor messages need a paid key.

## What is not finished

- Real money amounts for "Where the money goes" (SR&C has not given figures, so none are shown).
- The village impact map, and pages for SR&C business projects (the pages say "coming soon" and are hidden from the menu).
- Two-step sign-in (a code on top of the password).
- A full test of installing the field app on a real phone and resending offline photos over the live HTTPS site.
- Final review of the privacy text by SR&C.

## Platform choice and estimated costs

*IS 404 handoff, December 3, 2026*

**Recommendation:** Keep the website, publishing tools, and Lite CRM in the existing Node.js and PostgreSQL application, and use a verified provider for transactional email. This keeps partner, donor, inquiry, and publishing work in one SR&C-owned system. The costs below are provisional until AWS usage, provider accounts, and any renewal for an SR&C-owned domain registered elsewhere are confirmed.

### Build, configure, or buy

| Area | Build | Configure | Buy | Recommendation |
|---|---|---|---|---|
| **CRM** | Extend the existing admin site and database. No separate license, but this requires the most engineering and ongoing maintenance. | HubSpot Free is listed for up to 2 users. Check user limits, data export, roles, and fit with the custom inquiry process. | HubSpot Starter is a paid per-user option. Confirm the checkout price and required features before choosing it. | Build in the existing app. It fits the required statuses, owner assignment, notes, export permissions, and audit trail without creating a second contact database. |
| **CMS / site management** | Extend the existing publishing tools and content history. No separate license; SR&C owns the code and its support. | An open-source headless CMS such as Strapi has no license fee, but SR&C would still manage updates, backups, access, and integration on AWS. | WordPress.com Business is $40/month when billed monthly, including hosting and plan features. Moving would create a second content system. | Build on the current app. The site and content tables already exist, so this avoids duplicate hosting and split publishing permissions. |
| **Email** | Run a mail server without a vendor subscription, but SR&C would be responsible for delivery, abuse prevention, security, and reputation. | Use the existing Resend integration on Free if the account and domain are verified: $0/month for up to 3,000 emails/month and 100/day. | Resend Pro is $20/month for 50,000 emails/month, with no daily limit. Upgrade only if volume or operational needs require it. | Configure Resend Free for low-volume transactional email if verified. Defer Klaviyo unless SR&C needs opt-in marketing email or SMS campaigns. Otherwise compare Amazon SES and confirm sending limits and SPF, DKIM, and DMARC before launch. |

**Scope:** These are platform choices and monthly costs. Building the CRM workflows, adding two-step sign-in, authenticating the email domain, setting up backups, and completing accessibility, privacy, audit-control, and staff-handoff work are separate implementation or launch tasks.

### Estimated monthly service costs

USD per month. AWS figures below come from the December 2 team handoff. They are estimates, not a live bill or a final total for every service.

| Service | Monthly cost | Status and what to check |
|---|---:|---|
| EC2 / Elastic Beanstalk app servers | $9.64–$19.27 | Estimate for 1–2 t3.micro instances; low and high cases. |
| Application Load Balancer | $19.50–$22.50 | Estimate covering hourly charge and capacity units. |
| Public IPv4 addresses | $10.95–$14.60 | Estimate based on 3–4 public addresses in the handoff model. |
| RDS PostgreSQL instance | $37.23 | Estimate for a db.t4g.small, Single-AZ instance. |
| RDS allocated storage | $2.80–$3.50 | Estimate for the team's selected 20 GiB. |
| EBS app-server disks | $1.00–$2.00 | Estimate for an 8 GiB root volume per app server. |
| AWS Secrets Manager | $0.40 | Estimate for one secret. |
| CloudWatch Logs, data transfer, and DNS | $1.00–$4.00 | Combined estimate; split out actual bills if service-by-service amounts are needed. |
| CRM/CMS software license | $0 additional | Assumes the recommended features run in the existing app and within the AWS estimate. Extra usage could increase AWS charges. |
| Transactional email (Resend Free, if confirmed) | $0 plan fee | Unverified. Confirm the SR&C-owned account and plan, usage, sending domain, SPF/DKIM/DMARC, and whether the app still uses email stubs. |
| Domain registration / renewal | $0 through Route 53 | No Route 53 Registrar purchase or renewal. The course-provided `intex.4-02.is404.net` address costs the team $0. If SR&C uses its own domain from another registrar, add that registrar's renewal cost. |
| Production AI service | $0 planned | The recommendation adds no paid AI service at runtime. Include the cost of any paid service SR&C chooses for production. |

**Known subtotal:** The itemized AWS estimate is about **$83–$104/month**, plus $0 for the proposed custom CRM/CMS license and $0 for Route 53 domain registration. Resend is $0 only if its Free plan is confirmed. A renewal for an SR&C-owned domain registered elsewhere is not included until the registrar and payer are confirmed. AWS usage, taxes, and SR&C's budget ceiling also need verification.

**RDS storage:** The project team selected 20 GiB. This is intended to meet the company's needs and allow room to grow at an affordable cost.

### AI disclosure

AI was used to organize client requirements, compare build/configure/buy options, find public list prices, and draft this decision and disclosure. The team supplied the requirements, reviewed the existing handoff and implementation notes, checked assumptions, and remains responsible for confirming account ownership, actual charges, and the final recommendation. AI did not access production customer records or change AWS, the website, or the CRM.

### Pricing sources

[Amazon SES pricing](https://aws.amazon.com/ses/pricing/) · [Resend pricing](https://resend.com/pricing) · [HubSpot CRM pricing](https://www.hubspot.com/pricing/crm/) · [WordPress.com plans](https://wordpress.com/pricing/)

*Provider prices were checked December 3, 2026, before taxes and promotional changes. Verify prices at purchase.*

## Where to get help

- Something looks wrong on the live site: check https://intex.4-02.is404.net/health (should say `ok`) and https://intex.4-02.is404.net/health/deep (also checks the database). If `/health/deep` shows an error, the site is up but cannot reach its database; tell whoever manages the AWS account.
- Cannot sign in: ask an admin to confirm your account is active and to reset your password.
- Anything else: see the list of documents at the end of Part 3.

---

# Part 2: Running and looking after it

You do not need to understand the code for this part, but you do need a terminal and, for the live site, access to the team's AWS account.

## The live site

- Address: https://intex.4-02.is404.net, running on AWS Elastic Beanstalk (Sydney region) with an RDS PostgreSQL database and a private S3 bucket for field photos.
- The website files and the database are updated separately. A new version of the site is uploaded as a zip in Elastic Beanstalk. Database changes are SQL files run by hand as the database owner (see "Updating the live database" below).
- Settings and passwords are never stored in the code. They live in Elastic Beanstalk environment properties and AWS Secrets Manager. Do not paste them into chats or documents.

## Try it on your own computer

You need Node.js 22 or newer, and Docker (for a local database).

1. Start the database (any password you choose; port 5434 avoids clashes):
   ```
   docker run -d --name srca-pg16 -e POSTGRES_PASSWORD=<choose one> -e POSTGRES_DB=srca -p 5434:5432 postgres:16
   ```
2. Copy `.env.example` to `.env` and fill in the blanks. For a local copy: `DB_HOST=localhost`, `DB_PORT=5434`, `DB_NAME=srca`, `DB_SSL=false`, `USE_STUBS=true`, `DB_ADMIN_USER=postgres` with the password from step 1, `DB_USER=srca_web_local` with any password, and a long random `SESSION_SECRET`.
3. `npm install`
4. `npm run db:load` creates every table and loads sample data. **It erases whatever is in that database**, so never point it at the live one. It refuses to run if `NODE_ENV=production`.
5. `npm start`, then open http://localhost:3000.
6. Give the sample staff accounts a password (the password is typed into the window and never saved to a file):
   ```powershell
   $env:DEV_SEED_PASSWORD = Read-Host "Dev password"
   npm run db:dev-passwords
   Remove-Item Env:DEV_SEED_PASSWORD
   ```
   Sample accounts: `hannah.lindgren@srca.example` (admin), `marcus.bell@srca.example` (editor), `ruth.maeta@srca.example` (viewer). Run step 6 again after every `npm run db:load`.

No database handy? Put a password of 12 or more characters in `TEST_LOGIN_PASSWORD` in `.env`, restart, and sign in as `test.admin@srca.test`, `test.editor@srca.test` or `test.field@srca.test`. These accounts can look around but cannot save anything, and they do not exist on the live site. Step-by-step: `docs/localloginguide.md`.

With `USE_STUBS=true`, email, photo storage and AI are faked on your computer (emails are only written to the log, photos go to a local folder), so nothing is sent or stored outside your machine.

## Settings (environment variables)

All setting names are listed in `.env.example`. The important ones:

| Setting | Meaning |
|---|---|
| `NODE_ENV` | `development` locally, `production` on the live site (turns on HTTPS-only and switches off test logins and the destructive database scripts) |
| `SESSION_SECRET` | Long random text that protects sign-in sessions |
| `PUBLIC_BASE_URL` | The site's public address, used in emails |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_SSL`, `DB_USER`, `DB_PASSWORD` | Database connection (on AWS the login comes from `DB_CREDENTIALS`, a Secrets Manager secret) |
| `USE_STUBS` | `true` fakes email, photo storage and AI. `MAIL_STUB` and `AI_STUB` override it for one service |
| `MAIL_FROM`, `RESEND_API_KEY` | Sending email through Resend |
| `S3_BUCKET`, `AWS_REGION` | Where field photos are stored; without a bucket they go to a local folder |
| `AI_PROVIDER`, `LLM_API_KEY`, `AI_MODEL`, `AI_DAILY_CAP` | AI assistant: `gemini` (default) or `anthropic`, the key, the model name, and the most calls allowed per 24 hours (default 40) |

## Putting a new version on the live site

1. Make a zip of the project **without** `node_modules`, `.git`, `.env*` and `.local-uploads`. Using `git archive` on a committed version does this correctly.
2. In AWS Elastic Beanstalk, choose the environment, then **Upload and deploy**. Upload the zip. Files over 10 MB cannot be uploaded in the browser, so a larger zip may need an S3 upload instead.
3. The platform health check should use the path `/health`.
4. Keep the environment at **one instance**. Sign-in sessions are held in the server's memory, so more than one instance would sign people out at random.

## Updating the live database

Some releases need database changes. They are run **before** the new site version, by the database owner (not the app's own login), from a computer that can reach the database:

1. Any file in `db/migrations/` that has not been run yet. Current files: `2026-12-03-staff-accounts.sql` and `2026-12-03-delete-and-archive.sql`. Each is safe to run twice.
2. `db/app-role.sql`, which gives the app exactly the permissions it needs and no more. Re-run it whenever the app gains a feature that touches a new table or column; the page shows "permission denied" until you do.

`scripts/apply-rds-update.js` runs the delete-and-archive migration and `app-role.sql` together (set the `DB_*` and `DB_ADMIN_*` variables first). It is a one-time helper and can be deleted once the live database is up to date.

Open items for the live setup (cleanup of temporary AWS resources, rotating the database password, re-running grants) are tracked in the INTEX folder's `DEPLOY_TODO.md`.

## Quick health checks

| Address | Tells you |
|---|---|
| `/health` | The site process is running (this is what the load balancer checks) |
| `/health/deep` | The site **and** the database both work. Failures show only `error`; the reason is in the Elastic Beanstalk logs |
| `npm run budget` | Developer check that the field app stays under 1 MB on first load (the field app must work on slow connections) |

---

# Part 3: Technical reference

**Stack:** Node.js 22+ and Express 4, server-rendered EJS views, plain CSS and vanilla JavaScript, PostgreSQL 16 through `pg` with raw SQL files. No front-end framework and no build step.

## Commands

| Command | Does |
|---|---|
| `npm start` / `npm run dev` | Run `server.js` (what Elastic Beanstalk runs) / run with restart on change |
| `npm run db:load` | Reload schema (`db/sr&c_schema.sql`, 35 tables plus sample data) and `db/app-role.sql`. Destructive; refuses in production |
| `npm run db:dev-passwords` | Set the sample staff passwords from `DEV_SEED_PASSWORD`; refuses in production; touches only `@srca.example` accounts |
| `npm run budget` | Sign in and measure the field app's first load; fails over 1 MB or if anything from another host is loaded |

## Pages and routes

- **Public:** `/` (home with results from the database), `/about`, `/get-involved`, `/contact` (+ `/contact/thanks`), `/updates` and `/updates/:slug`, `/accountability`, `/privacy`, `/field-photos/:id.jpg` (consent-checked). `/our-work`, `/businesses`, `/impact-map` render "coming soon" pages and are hidden from the menu. `/health`, `/health/deep`.
- **Staff** (`/login` = `/admin/login`, `/admin/logout`, `/admin/password`): `/admin` dashboard; `/admin/review`; `/admin/inquiries` and `/admin/inquiries/:id` (status, owner, note, reply, close, delete, AI triage and review); `/admin/crm` and `/admin/crm/:id` (status, owner, note, contact, edit, delete); `/admin/updates` (new, edit, publish, unpublish, archive, restore, delete); `/admin/photos` (withdraw consent); `/admin/export`; `/admin/users`.
- **Field:** `/field`, `/field/new`, and the API `GET /field/api/token`, `GET /field/api/my-entries`, `GET /field/api/entries/:id`, `POST /field/api/sync`.

Which role may use each tool is defined once in `src/access.js`.

## Folder layout

| Path | What it is |
|---|---|
| `server.js` | Entry point |
| `src/config.js` | Reads environment variables; exits with a clear message when a required one is missing |
| `src/app.js` | Express setup: health checks, HTTPS redirect, helmet, compression, static caching, body limits, sessions, CSRF, views, 404 and error pages |
| `src/access.js`, `src/nav.js`, `src/adminNav.js` | Role rules; public menu (a `built` flag per page); staff sidebar |
| `src/routes/` | `public.js`, `admin.js`, `field.js` |
| `src/middleware/` | `session.js`, `csrf.js`, `rateLimit.js` (limits and honeypot), `https.js`, `auth.js` |
| `src/integrations/` | `db.js` (pool), `mail.js` (Resend), `storage.js` (S3 or local stub), `ai.js` (Gemini or Anthropic) |
| `src/db/queries/` | One `.sql` file per query (`q01`-`q16`, `app-*.sql`); `src/db/index.js` loads and runs them with bind parameters |
| `src/fieldEntry.js`, `fieldPhoto.js`, `fieldJpeg.js` | Field entry rules, photo rules, JPEG checks and metadata removal |
| `src/inquiry.js`, `staffAccounts.js`, `password.js`, `csv.js`, `testAccounts.js`, `dbDown.js` | Inquiry form rules, staff account rules, scrypt hashing, CSV writer, database-free test accounts, "database not connected" handling |
| `src/content.js` | Public copy and photo lists (client material only) |
| `src/views/` | EJS templates: `layouts/`, `partials/`, `public/`, `admin/`, `field/` |
| `public/` | `css/` (`tokens.css` holds every brand value), `js/`, `fonts/` (self-hosted Bricolage Grotesque and Plus Jakarta Sans), `img/photos/` (800 and 1600 px, plus `optimized/` 480 px), `field/` (service worker, manifest, offline page, icons) |
| `db/` | `sr&c_schema.sql`, `app-role.sql`, `migrations/`, `global-bundle.pem` (AWS database certificate authority) |
| `scripts/` | `db-load.js`, `set-dev-passwords.js`, `field-budget.js`, `apply-rds-update.js` |
| `docs/` | Operations notes and checklists (list below) |

## Security model

- Staff go through `requireLogin` (re-reads role and active flag on every request) and `requireRole`. Hiding a menu link is a courtesy; the route check is the security.
- scrypt password hashes; one generic sign-in error with padded failure time; 10 failed sign-ins per 15 minutes; session regenerated at sign-in; CSRF token on every POST (field sync uses the `X-CSRF-Token` header and fetches a fresh token from `GET /field/api/token`); honeypot on public forms; body size limits; helmet Content-Security-Policy allowing only this site's own files; `no-store` on staff pages.
- The app connects as a member of the least-privilege database role `srca_web`, never `postgres` or the RDS master user. Grants are in `db/app-role.sql`; when a query touches a new table or column, add the grant there.
- Sessions use the in-memory store, so run one instance (or add sticky sessions or a shared store before scaling).
- Public data rules: results count approved entries only; stories need an approved entry and active story consent; photos need an approved entry and active photo consent for everyone shown.
- Inquiry IP addresses are stored only as an HMAC. Sensitive staff actions write an `audit_log` row; the app role can insert into it but not read it (one column-level read exception supports the "edited after earlier review" label).
- With `NODE_ENV=production` the app requires HTTPS (health checks exempt) and test logins are off.

## Field app

- Entries are saved in the phone's IndexedDB first (`public/js/field-queue.js`) and sent one at a time, with backoff, by `field-sync.js`.
- `POST /field/api/sync` is idempotent because the phone creates the entry UUID: a new id inserts; the same id with a newer `recorded_at` replaces the entry and returns it to pending; same or older changes nothing. Responses: `200 synced`, `400 invalid` (per-field errors), `401 signed_out`, `403 forbidden` (someone else's id), `500 error`. `recorded_by` always comes from the session. Rules live in `src/fieldEntry.js`.
- The service worker `public/field/sw.js` (scope `/field`) caches only the app shell and never `/field/api/*`. Change its `VERSION` whenever a cached file changes. The field layout must not load `fonts.css`, `site.css`, `nav.js` or anything from another host.
- Photos: one JPEG per entry, resized and stripped of metadata on the phone, validated again on the server, stored privately (S3 when `S3_BUCKET` is set, otherwise `.local-uploads/`), shown only after consent checks. Unsent drafts survive days offline (cookie `srca.fieldOwner`, 14 days; sign-in cookie `srca.sid`, 8 hours).
- Install and offline resend on a real phone over HTTPS are still untested.

## Caching

Text responses are compressed by the app. `/fonts/*` are cached for a year (a new font needs a new file name), `/field/*` for a day, everything else for 5 minutes and then revalidated. The service worker is served `no-cache`.

## Adding the impact map later

The Content-Security-Policy allows only this site's own files. For a map, self-host Leaflet's JS and CSS under `public/` (no CDN), add the OpenStreetMap tile host to `img-src` in `src/app.js`, and keep the map off `/field` (it would break the size budget).

## More documents

| File | Contents |
|---|---|
| `docs/README.md` | Health checks, database roles and what each is allowed to do |
| `docs/localloginguide.md` | Signing in locally without a database |
| `docs/field-offline-explained.md`, `docs/field-offline-test.md` | How the offline field app works; test checklist |
| `docs/ai-triage.md`, `docs/AI_DISCLOSURE.md` | AI service, data sent, cost cap, outage behaviour; disclosure statement |
| `docs/security-checklist.md`, `docs/threat-model.md` | Security checklist and threat model |
| `PRODUCT.md` | Product and brand context |
